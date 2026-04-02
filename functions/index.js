const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");
const jwt = require("jsonwebtoken");
const http2 = require("http2");

admin.initializeApp();
const db = admin.firestore();

const getApnsConfig = () => ({
  keyId: process.env.APNS_KEY_ID || "",
  teamId: process.env.APNS_TEAM_ID || "",
  key: (process.env.APNS_KEY || "").replace(/\\n/g, "\n"),
});

const createApnsToken = (keyId, teamId, key) => {
  return jwt.sign({}, key, {
    algorithm: "ES256",
    keyid: keyId,
    issuer: teamId,
    expiresIn: "1h",
  });
};

const sendToApns = (deviceToken, title, body, config, endpoint) => {
  return new Promise((resolve, reject) => {
    const token = createApnsToken(config.keyId, config.teamId, config.key);
    const client = http2.connect(endpoint);

    const payload = JSON.stringify({
      aps: {
        alert: { title, body },
        sound: "default",
        badge: 1,
      },
    });

    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${deviceToken}`,
      authorization: `bearer ${token}`,
      "apns-topic": "com.choreguard.app",
      "apns-push-type": "alert",
      "apns-priority": "10",
    });

    let responseData = "";
    let status = 0;

    req.on("response", (headers) => {
      status = headers[":status"];
    });

    req.on("data", (chunk) => {
      responseData += chunk;
    });

    req.on("end", () => {
      client.close();
      if (status === 200) {
        resolve({ success: true, endpoint });
      } else {
        resolve({ success: false, status, error: responseData, endpoint });
      }
    });

    req.on("error", (err) => {
      client.close();
      reject(err);
    });

    req.write(payload);
    req.end();
  });
};

const sendApnsPush = async (deviceToken, title, body, config) => {
  // Clean token - remove any spaces, angle brackets, quotes
  const cleanToken = deviceToken.replace(/[<>\s"]/g, "").trim();
  
  console.log("Token length:", cleanToken.length, "Token preview:", cleanToken.substring(0, 20) + "...");
  console.log("Key ID:", config.keyId, "Team ID:", config.teamId, "Key starts with:", config.key.substring(0, 30));

  const endpoints = [
    "https://api.sandbox.push.apple.com",
    "https://api.push.apple.com",
  ];

  for (const endpoint of endpoints) {
    try {
      console.log("Trying endpoint:", endpoint);
      const result = await sendToApns(cleanToken, title, body, config, endpoint);
      if (result.success) {
        console.log("SUCCESS via", endpoint);
        return result;
      }
      console.log("Failed on", endpoint, "status:", result.status, "error:", result.error);
    } catch (err) {
      console.log("Error on", endpoint, err.message);
    }
  }
  return { success: false, error: "All endpoints failed" };
};

exports.sendPushNotification = onDocumentCreated(
  "families/{familyId}/notifications/{notifId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return null;

    const notif = snap.data();
    const familyId = event.params.familyId;

    if (!notif.forRole || !notif.title) return null;

    const config = getApnsConfig();
    if (!config.keyId || !config.teamId || !config.key) {
      console.log("APNs not configured. keyId:", config.keyId, "teamId:", config.teamId, "hasKey:", !!config.key);
      return null;
    }

    try {
      const membersSnap = await db
        .collection("families")
        .doc(familyId)
        .collection("members")
        .get();

      const targetTokens = [];

      for (const memberDoc of membersSnap.docs) {
        const member = memberDoc.data();
        const userId = memberDoc.id;

        let shouldReceive = false;
        if (notif.forRole === "child") {
          if (member.role === "child") {
            if (!notif.childId || member.childId === notif.childId) {
              shouldReceive = true;
            }
          }
        } else if (notif.forRole === "handler") {
          if (member.role !== "child") {
            shouldReceive = true;
          }
        }

        if (shouldReceive) {
          const userDoc = await db.collection("users").doc(userId).get();
          if (userDoc.exists) {
            const userData = userDoc.data();
            if (userData.pushToken) {
              console.log("Found token for user", userId, "role:", member.role);
              targetTokens.push(userData.pushToken);
            } else {
              console.log("No pushToken for user", userId);
            }
          }
        }
      }

      if (targetTokens.length === 0) {
        console.log("No target tokens found");
        return null;
      }

      console.log(`Sending push to ${targetTokens.length} devices`);

      const results = await Promise.all(
        targetTokens.map((token) =>
          sendApnsPush(token, notif.title, notif.body || "", config).catch(
            (err) => {
              console.log("Send error:", err.message);
              return { success: false };
            }
          )
        )
      );

      console.log("Final results:", JSON.stringify(results));

      await new Promise((r) => setTimeout(r, 5000));
      try {
        await snap.ref.delete();
      } catch (e) {
        /* ignore */
      }

      return null;
    } catch (error) {
      console.error("Push notification error:", error);
      return null;
    }
  }
);
