// Firebase web config (from Firebase Console > Project settings > Your apps)
export const firebaseConfig = {
  apiKey: "AIzaSyAa1iFLpAz-kW6wadXDF5hpAoJKUo5hynw",
  authDomain: "tasksetu-7bdad.firebaseapp.com",
  projectId: "tasksetu-7bdad",
  storageBucket: "tasksetu-7bdad.firebasestorage.app",
  messagingSenderId: "35049515031",
  appId: "1:35049515031:web:8de02f1663104c9c219452"
};

export const appSettings = {
  // Firebase Console > Project settings > Cloud Messaging > Web Push certificates > "Key pair"
  vapidKey: "PASTE_WEB_PUSH_KEY_PAIR_HERE",
  // Optional: restrict sign-up to official domains, e.g. ["hpcl.in"]. Empty = allow all.
  allowedEmailDomains: [],
  appVersion: "2.0.0"
};
