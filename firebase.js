// firebase.js — ChoreGuard Firebase Configuration
import { initializeApp } from "firebase/app";
import { initializeAuth, getReactNativePersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";
import AsyncStorage from "@react-native-async-storage/async-storage";

const firebaseConfig = {
  apiKey: "AIzaSyDYKDQPT0MwEkcNes4FYgrf9SkUCvvT_xo",
  authDomain: "choreguard.firebaseapp.com",
  projectId: "choreguard",
  storageBucket: "choreguard.firebasestorage.app",
  messagingSenderId: "543705977914",
  appId: "1:543705977914:web:b4ab94818bf2bd74c59103",
  measurementId: "G-ZWLY816E9J",
};

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
const db = getFirestore(app);
const storage = getStorage(app);
const functions = getFunctions(app, "us-central1");

export { auth, db, storage, functions };
