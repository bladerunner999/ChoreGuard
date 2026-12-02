const { onDocumentCreated, onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const apn = require("@parse/node-apn");

admin.initializeApp();
const db = admin.firestore();

const BUNDLE_ID = "com.choreguard.app";

// Build an APNs provider. sandbox=true for dev builds, false for production.
function makeApnProvider(sandbox) {
  const rawKey = (process.env.APNS_KEY || "").replace(/\\n/g, "\n");
  return new apn.Provider({
    token: {
      key: rawKey,
      keyId: process.env.APNS_KEY_ID || "C5R644DRTX",
      teamId: process.env.APNS_TEAM_ID || "53D2AZ29JU",
    },
    production: !sandbox,
  });
}

async function sendApnsAlert(token, title, body, sandbox) {
  const provider = makeApnProvider(sandbox);
  const note = new apn.Notification({
    alert: { title, body: body || "" },
    sound: "default",
    badge: 1,
    topic: BUNDLE_ID,
    expiry: Math.floor(Date.now() / 1000) + 3600,
  });
  const result = await provider.send(note, token);
  provider.shutdown();
  return result;
}

// Fixed-window per-user rate limiter. Backs the abuse controls on callable
// functions (App Check is the recommended additional native-layer defense).
// Throws resource-exhausted once maxPerHour is exceeded within the window.
async function checkRateLimit(uid, key, maxPerHour) {
  const ref = db.collection("rateLimits").doc(`${uid}_${key}`);
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  await db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    const data = snap.exists ? snap.data() : null;
    if (!data || now - (data.windowStart || 0) > windowMs) {
      txn.set(ref, { windowStart: now, count: 1 });
      return;
    }
    if ((data.count || 0) >= maxPerHour) {
      throw new HttpsError("resource-exhausted", "Too many attempts. Please try again later.");
    }
    txn.update(ref, { count: (data.count || 0) + 1 });
  });
}

async function sendApnsSilent(token, data, sandbox) {
  const provider = makeApnProvider(sandbox);
  const note = new apn.Notification({
    contentAvailable: 1,
    pushType: "background",
    priority: 5,
    topic: BUNDLE_ID,
    payload: data,
    expiry: Math.floor(Date.now() / 1000) + 60,
  });
  const result = await provider.send(note, token);
  provider.shutdown();
  return result;
}

// ── sendPushNotification ──────────────────────────────────────────────────────
exports.sendPushNotification = onDocumentCreated(
  "families/{familyId}/notifications/{notifId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return null;
    const notif = snap.data();
    const familyId = event.params.familyId;
    if (!notif.forRole || !notif.title) return null;

    try {
      const usersSnap = await db.collection("users")
        .where("familyId", "==", familyId)
        .get();

      const targetTokens = [];
      for (const userDoc of usersSnap.docs) {
        const user = userDoc.data();
        const roleMatch =
          (notif.forRole === "child" && user.role === "child" && (!notif.childId || user.childId === notif.childId)) ||
          (notif.forRole === "handler" && user.role !== "child");
        if (roleMatch && user.pushToken) {
          targetTokens.push({ token: user.pushToken, sandbox: user.pushTokenSandbox !== false });
        }
      }

      if (targetTokens.length === 0) {
        console.log("No target tokens found");
        return null;
      }

      console.log(`Sending push to ${targetTokens.length} devices`);
      const results = await Promise.all(
        targetTokens.map(async ({ token, sandbox }) => {
          try {
            const r = await sendApnsAlert(token, notif.title, notif.body || "", sandbox);
            const ok = r.sent.length > 0;
            if (!ok) console.log("APNs failed:", JSON.stringify(r.failed));
            return { success: ok };
          } catch (err) {
            return { success: false, error: err.message };
          }
        })
      );
      console.log("Results:", JSON.stringify(results));

      await new Promise((r) => setTimeout(r, 2000));
      try { await snap.ref.delete(); } catch (e) { /* ignore */ }
      return null;
    } catch (error) {
      console.error("Push notification error:", error);
      return null;
    }
  }
);

// ── claimReward ───────────────────────────────────────────────────────────────
// Children can't write families/{id}/settings/app (parent-only per rules), so a
// reward claim from a child device would silently fail. This runs with the Admin
// SDK and updates both the star balance and the reward's claimedByKids atomically.
exports.claimReward = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Must be signed in.");
  const { rewardId, childId } = request.data;
  if (!rewardId || !childId) throw new HttpsError("invalid-argument", "rewardId and childId required.");

  const callerSnap = await db.collection("users").doc(request.auth.uid).get();
  if (!callerSnap.exists) throw new HttpsError("not-found", "User not found.");
  const caller = callerSnap.data();
  const familyId = caller.familyId;
  if (!familyId) throw new HttpsError("failed-precondition", "No family.");
  // A child may only claim for themselves; parents/guardians may grant to any child.
  if (caller.role === "child" && caller.childId !== childId) {
    throw new HttpsError("permission-denied", "Children can only claim their own rewards.");
  }

  const rewardRef = db.collection("families").doc(familyId).collection("rewards").doc(rewardId);
  const settingsRef = db.collection("families").doc(familyId).collection("settings").doc("app");

  await db.runTransaction(async (txn) => {
    const [rewardDoc, settingsDoc] = await Promise.all([txn.get(rewardRef), txn.get(settingsRef)]);
    if (!rewardDoc.exists) throw new HttpsError("not-found", "Reward not found.");
    const reward = rewardDoc.data();
    if (reward.childId && String(reward.childId) !== String(childId)) {
      throw new HttpsError("permission-denied", "Reward is not for this child.");
    }
    const claimedBy = reward.claimedByKids || [];
    if (claimedBy.includes(childId)) throw new HttpsError("failed-precondition", "Already claimed.");

    const stars = (settingsDoc.exists && settingsDoc.data().stars) || {};
    const balance = stars[childId] || 0;
    const cost = reward.cost || 0;
    if (balance < cost) throw new HttpsError("failed-precondition", "Not enough stars.");

    stars[childId] = balance - cost;
    txn.set(settingsRef, { stars }, { merge: true });
    txn.update(rewardRef, { claimedByKids: [...claimedBy, childId] });
  });

  return { success: true };
});

// ── approveChore ──────────────────────────────────────────────────────────────
// ── lookupFamilyByCode ────────────────────────────────────────────────────────
// Used by the "join as child" flow before the caller is a family member, so
// Firestore rules can't scope the read. Returns only the minimal child info
// needed for the picker — never the full members/family documents.
exports.lookupFamilyByCode = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Must be signed in.");
  const { code } = request.data;
  if (!code || typeof code !== "string") throw new HttpsError("invalid-argument", "code required.");

  // Throttle to blunt family-code brute-force / enumeration.
  await checkRateLimit(request.auth.uid, "lookupFamily", 20);

  const famSnap = await db.collection("families").where("code", "==", code.trim().toUpperCase()).limit(1).get();
  if (famSnap.empty) throw new HttpsError("not-found", "Family not found.");
  const famDoc = famSnap.docs[0];
  const familyId = famDoc.id;

  const membersSnap = await db.collection("members").where("familyId", "==", familyId).get();
  const children = membersSnap.docs.map((d) => {
    const data = d.data();
    return { id: data.legacyChildId || d.id, name: data.displayName || data.name || "Unknown", emoji: data.emoji || "🧒" };
  });

  return { familyId, code: famDoc.data().code, children };
});

exports.approveChore = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Must be signed in.");
  const parentUid = request.auth.uid;
  const { submissionId, reviewNote } = request.data;
  if (!submissionId) throw new HttpsError("invalid-argument", "submissionId required.");

  const callerSnap = await db.collection("users").doc(parentUid).get();
  if (!callerSnap.exists) throw new HttpsError("not-found", "User not found.");
  const caller = callerSnap.data();
  if (caller.role !== "parent") throw new HttpsError("permission-denied", "Parents only.");
  const callerFamilyId = caller.familyId;

  const eventId = `approve_${submissionId}`;
  const eventRef = db.collection("processedEvents").doc(eventId);
  const eventSnap = await eventRef.get();
  if (eventSnap.exists) return { success: true, code: "already_processed" };
  await eventRef.set({ processedAt: admin.firestore.FieldValue.serverTimestamp(), result: "in_progress" });

  const submissionSnap = await db.collection("proofSubmissions").doc(submissionId).get();
  if (!submissionSnap.exists) throw new HttpsError("not-found", "Submission not found.");
  const submission = submissionSnap.data();
  if (submission.familyId !== callerFamilyId) throw new HttpsError("permission-denied", "Wrong family.");
  if (submission.status !== "pending") throw new HttpsError("failed-precondition", `Already ${submission.status}.`);

  const choreSnap = await db.collection("chores").doc(submission.choreId).get();
  const choreName = choreSnap.exists ? choreSnap.data().title : "chore";
  const now = admin.firestore.Timestamp.now();

  await db.runTransaction(async (txn) => {
    const fresh = await txn.get(db.collection("proofSubmissions").doc(submissionId));
    if (fresh.data().status !== "pending") throw new HttpsError("failed-precondition", "Already reviewed.");
    txn.update(db.collection("proofSubmissions").doc(submissionId), { status: "approved", reviewedAt: now, reviewedBy: parentUid, reviewNote: reviewNote || null });
    txn.update(db.collection("chores").doc(submission.choreId), { status: "approved", approvedAt: now, approvedBy: parentUid });
  });

  // Note: filter `removed` in JS rather than in the query — chores written by
  // the client's setTasksFS path historically omit the field, and a
  // `where("removed","==",false)` clause silently excludes field-less docs,
  // which could mark a child "all done" while tasks are still pending.
  const siblingsSnap = await db.collection("chores")
    .where("familyId", "==", callerFamilyId)
    .where("childId", "==", submission.childId)
    .get();

  const activeSiblings = siblingsSnap.docs.filter(d => d.data().removed !== true);
  const allDone = activeSiblings.length > 0 &&
    activeSiblings.every(d => d.data().status === "approved");

  if (allDone) {
    await db.collection("members").doc(`${callerFamilyId}_${submission.childId}`).update({
      currentShieldState: "unlocked",
      shieldStateUpdatedAt: now,
    });
  }

  await db.collection("families").doc(callerFamilyId).collection("notifications").add({
    forRole: "child", childId: submission.childId,
    title: allDone ? "Chore approved! 🎉" : "Chore approved! ✅",
    body: allDone
      ? `"${choreName}" was approved. Your apps are unlocked!`
      : `"${choreName}" was approved. Keep going — more tasks to complete!`,
    createdAt: now,
  });

  await eventRef.update({ result: "success" });
  return { success: true };
});

// ── rejectChore ───────────────────────────────────────────────────────────────
exports.rejectChore = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Must be signed in.");
  const parentUid = request.auth.uid;
  const { submissionId, reviewNote } = request.data;
  if (!submissionId) throw new HttpsError("invalid-argument", "submissionId required.");
  if (!reviewNote || reviewNote.trim().length < 1) throw new HttpsError("invalid-argument", "Review note required.");

  const callerSnap = await db.collection("users").doc(parentUid).get();
  if (!callerSnap.exists) throw new HttpsError("not-found", "User not found.");
  const caller = callerSnap.data();
  if (caller.role !== "parent") throw new HttpsError("permission-denied", "Parents only.");
  const callerFamilyId = caller.familyId;

  const eventId = `reject_${submissionId}`;
  const eventRef = db.collection("processedEvents").doc(eventId);
  const eventSnap = await eventRef.get();
  if (eventSnap.exists) return { success: true, code: "already_processed" };
  await eventRef.set({ processedAt: admin.firestore.FieldValue.serverTimestamp(), result: "in_progress" });

  const submissionSnap = await db.collection("proofSubmissions").doc(submissionId).get();
  if (!submissionSnap.exists) throw new HttpsError("not-found", "Submission not found.");
  const submission = submissionSnap.data();
  if (submission.familyId !== callerFamilyId) throw new HttpsError("permission-denied", "Wrong family.");
  if (submission.status !== "pending") throw new HttpsError("failed-precondition", `Already ${submission.status}.`);

  const choreSnap = await db.collection("chores").doc(submission.choreId).get();
  const choreName = choreSnap.exists ? choreSnap.data().title : "chore";
  const now = admin.firestore.Timestamp.now();

  await db.runTransaction(async (txn) => {
    const fresh = await txn.get(db.collection("proofSubmissions").doc(submissionId));
    if (fresh.data().status !== "pending") throw new HttpsError("failed-precondition", "Already reviewed.");
    txn.update(db.collection("proofSubmissions").doc(submissionId), { status: "rejected", reviewedAt: now, reviewedBy: parentUid, reviewNote: reviewNote.trim() });
    txn.update(db.collection("chores").doc(submission.choreId), { status: "rejected", rejectedAt: now, rejectedBy: parentUid });
  });

  await db.collection("families").doc(callerFamilyId).collection("notifications").add({
    forRole: "child", childId: submission.childId,
    title: "Chore needs another try",
    body: `"${choreName}": ${reviewNote.trim()}`,
    createdAt: now,
  });

  await eventRef.update({ result: "success" });
  return { success: true };
});

// ── sendShieldCommand ─────────────────────────────────────────────────────────
exports.sendShieldCommand = onDocumentWritten("members/{memberId}", async (event) => {
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();
  if (!after) return null;

  const prevState = before?.currentShieldState;
  const newState = after.currentShieldState;
  if (prevState === newState) return null;
  if (newState !== "locked" && newState !== "unlocked") return null;

  const action = newState === "unlocked" ? "unshield" : "shield";

  const rawMemberId = event.params.memberId;
  const firstUnderscore = rawMemberId.indexOf("_");
  const parsedFamilyId = firstUnderscore !== -1 ? rawMemberId.substring(0, firstUnderscore) : after.familyId;
  const parsedChildId = after.legacyChildId || (firstUnderscore !== -1 ? rawMemberId.substring(firstUnderscore + 1) : null);

  console.log("Shield command:", action, "parsedFamilyId:", parsedFamilyId, "parsedChildId:", parsedChildId);

  if (!parsedFamilyId || !parsedChildId) {
    console.log("Could not determine familyId or childId");
    return null;
  }

  const usersSnap = await db.collection("users")
    .where("familyId", "==", parsedFamilyId)
    .where("childId", "==", parsedChildId)
    .limit(1).get();

  if (usersSnap.empty) {
    console.log("No user found for child", parsedChildId, "in family", parsedFamilyId);
    return null;
  }

  const childUserData = usersSnap.docs[0].data();
  const pushToken = childUserData.pushToken;
  if (!pushToken) {
    console.log("No push token for child", parsedChildId);
    return null;
  }

  const sandbox = childUserData.pushTokenSandbox !== false;
  try {
    const result = await sendApnsSilent(
      pushToken,
      { action, childName: after.displayName || "Champ" },
      sandbox
    );
    if (result.sent.length > 0) {
      console.log("Silent APNs push sent:", action);
    } else {
      console.log("Silent APNs push failed:", JSON.stringify(result.failed));
    }
  } catch (err) {
    console.log("Silent APNs push error:", err.message);
  }

  return null;
});

// ── deleteAccount ──────────────────────────────────────────────────────────────
// Satisfies Apple's in-app account deletion requirement (Guideline 5.1.1(v)).
// Runs with the Admin SDK so it can clean up data client-side rules deliberately
// block (proofSubmissions, proof photos in Storage are tamper-proof for clients).
//
// Behavior:
//  - Always deletes the caller's own users/{uid} doc, family membership record,
//    and Firebase Auth account.
//  - If the caller is a parent and is the LAST parent/guardian in the family,
//    cascades to delete the entire family's data (chores, child profiles,
//    proof submissions + photos, goals, rewards, custom apps, notifications,
//    settings, and the family doc itself) — matching the published privacy
//    policy's statement that deleting a family account removes all family data.
//  - If other parents/guardians remain, only this user's own access is removed;
//    the family stays intact for them.
//  - Child accounts never cascade — only their own login is removed.
exports.deleteAccount = onCall({ region: "us-central1" }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Must be signed in.");
  const uid = request.auth.uid;

  const userSnap = await db.collection("users").doc(uid).get();
  const userData = userSnap.exists ? userSnap.data() : {};
  const familyId = userData.familyId;
  const role = userData.role;

  const deletePaths = [db.collection("users").doc(uid)];

  if (familyId) {
    deletePaths.push(db.collection("families").doc(familyId).collection("members").doc(uid));

    if (role === "parent") {
      const famMembersSnap = await db.collection("families").doc(familyId).collection("members").get();
      // Any remaining non-child member (parent OR guardian/grandparent/etc.)
      // can still manage the family, so only cascade-delete when nobody but
      // this user (and children) is left — otherwise a departing parent would
      // destroy a guardian's access and all the kids' data.
      const remainingManagers = famMembersSnap.docs.filter(
        (d) => d.id !== uid && d.data().role !== "child"
      );

      if (remainingManagers.length === 0) {
        // Last managing adult — wipe the whole family.
        const [choresSnap, membersSnap, subsSnap, notifsSnap, goalsSnap, rewardsSnap, appsSnap, settingsSnap] =
          await Promise.all([
            db.collection("chores").where("familyId", "==", familyId).get(),
            db.collection("members").where("familyId", "==", familyId).get(),
            db.collection("proofSubmissions").where("familyId", "==", familyId).get(),
            db.collection("families").doc(familyId).collection("notifications").get(),
            db.collection("families").doc(familyId).collection("goals").get(),
            db.collection("families").doc(familyId).collection("rewards").get(),
            db.collection("families").doc(familyId).collection("customApps").get(),
            db.collection("families").doc(familyId).collection("settings").get(),
          ]);

        [choresSnap, membersSnap, subsSnap, notifsSnap, goalsSnap, rewardsSnap, appsSnap, settingsSnap]
          .forEach((snap) => snap.docs.forEach((d) => deletePaths.push(d.ref)));
        famMembersSnap.docs.forEach((d) => deletePaths.push(d.ref));
        deletePaths.push(db.collection("families").doc(familyId));

        try {
          const bucket = admin.storage().bucket();
          await bucket.deleteFiles({ prefix: `proof/${familyId}/` });
        } catch (err) {
          console.log("Storage cleanup error (non-fatal):", err.message);
        }
      }
    }
  }

  const batches = [];
  for (let i = 0; i < deletePaths.length; i += 450) {
    const batch = db.batch();
    deletePaths.slice(i, i + 450).forEach((ref) => batch.delete(ref));
    batches.push(batch.commit());
  }
  await Promise.all(batches);

  await admin.auth().deleteUser(uid);

  return { success: true };
});

// ── syncFamilyClaim ───────────────────────────────────────────────────────────
// Mirrors users/{uid}.familyId onto a Firebase Auth custom claim so Storage
// rules can check request.auth.token.familyId directly, instead of using a
// firestore.get() cross-service call from Storage rules — which proved
// unreliable in production testing (see firestore.rules history). Custom
// claims are read straight from the signed JWT, no cross-service call needed.
exports.syncFamilyClaim = onDocumentWritten("users/{uid}", async (event) => {
  const uid = event.params.uid;
  const after = event.data?.after?.exists ? event.data.after.data() : null;

  const familyId = after?.familyId || null;
  try {
    await admin.auth().setCustomUserClaims(uid, familyId ? { familyId } : null);
  } catch (err) {
    console.log("syncFamilyClaim error for", uid, ":", err.message);
  }
  return null;
});
