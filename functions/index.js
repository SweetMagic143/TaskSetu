// TaskSetu – push notification sender.
// Runs automatically whenever the app creates a document in "notifications".
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { setGlobalOptions } = require("firebase-functions/v2");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
// IMPORTANT: must be the SAME region as your Firestore database (Firestore > Data > location)
setGlobalOptions({ region: "asia-south1", maxInstances: 5 });

exports.sendPush = onDocumentCreated("notifications/{noteId}", async (event) => {
  const n = event.data && event.data.data();
  if (!n || !n.to) return;

  const tokenSnap = await getFirestore().collection("users").doc(n.to).collection("tokens").get();
  if (tokenSnap.empty) return;
  const tokens = tokenSnap.docs.map((d) => d.id);

  const url = n.taskId ? `./#/task/${n.taskId}` : n.groupId ? `./#/group/${n.groupId}` : "./#/notes";
  const unreadSnap = await getFirestore().collection('notifications')
    .where('to', '==', n.to).where('read', '==', false).get();
  const unreadCount = String(unreadSnap.size);
  const res = await getMessaging().sendEachForMulticast({
    tokens,
    data: { title: "TaskSetu", body: String(n.msg || "New update"), url, tag: event.params.noteId, unreadCount },
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
    android: { priority: "high" },
  });

  // Remove expired / uninstalled device tokens
  const dead = [];
  res.responses.forEach((r, i) => {
    const code = (r.error && r.error.code) || "";
    if (!r.success && (code.includes("registration-token-not-registered") || code.includes("invalid-registration-token") || code.includes("invalid-argument")))
      dead.push(tokenSnap.docs[i].ref.delete());
  });
  await Promise.all(dead);
});
