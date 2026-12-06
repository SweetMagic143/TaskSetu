# TaskSetu v3 deployment

**This is a test release.** JavaScript syntax checked, but not validated with live Firebase or real iPhone push. Use test accounts before deploying to staff.

## GitHub Pages
Your current site is https://sweetmagic143.github.io/TaskSetu/ .

1. Back up your existing GitHub repository and export a Firestore backup.
2. In GitHub, upload **all files inside `public/`** to the repository root, replacing `app.js`, `sw.js`, `firebase-config.js`, etc. Keep the `icons/` directory.
3. Commit. Allow Pages to deploy. Close and reopen the installed Home Screen app. If stale, remove and reinstall it.
4. **Do not upload** `firestore.rules`, `firebase.json`, or `functions/` to the GitHub Pages web root. Those are Firebase deployment files.

## Firebase (required for admin roles and announcements)
1. In Firebase Console > Firestore Database > Rules, replace rules with `firestore.rules` and Publish. Test on a separate Firebase project first.
2. Firebase CLI: `firebase login`, `firebase use tasksetu-7bdad`, then `firebase deploy --only firestore:rules,functions` (requires Node and Firebase CLI; Cloud Functions requires eligible billing).
3. Firebase Project Settings > Cloud Messaging > Web Push certificates: create/copy **public VAPID key** into `public/firebase-config.js` (replace PASTE_WEB_PUSH_KEY_PAIR_HERE), then commit this config to GitHub.
4. On each iPhone: install from Safari (iOS 16.4+), open Home Screen app, enable notifications in the app and allow Lock Screen + Badges in iOS Settings. Verify Profile says **On (push)**, not On (in-app).
5. GitHub deployment alone does **not** deploy Cloud Functions. Inspect Firebase Functions logs and users/{uid}/tokens to diagnose missing push. No instant delivery guarantee.

## Existing data and permissions
- No existing user, group or task is deleted by this release.
- The original group owner remains permanent. Group `admins` is optional for legacy groups and defaults to an empty array.
- Existing tasks have fixed `viewers` arrays. Newly appointed admins **will not see old group tasks** until a trusted admin migration adds their UID to those tasks. Existing attachments also have their own `viewers` arrays.
- When adding/removing an admin, historic task viewers are not automatically updated. **This is a known limitation**: remove access with a trusted server-side migration and verify permissions before HPCL rollout.
- New announcements capture group members at creation. Users who join later will not see older announcements unless migrated.
- Current rules still allow any signed-in user to read directory/group metadata, and group joins by ID. Restrict these before handling official data.
- Current attachment storage in Firestore is limited to approximately 700 KB per file; production should use a secured storage service.
- Reports include the task documents available to the user; group admins need viewers backfill for older tasks.

## Test checklist
1. Original admin adds co-admin; co-admin can publish announcement and manage members; ordinary member cannot.
2. Remove co-admin; check they lose admin controls and cannot write announcements.
3. Open group photo and member profile/photo; tap outside image to close.
4. Invite section stays collapsed until tapped.
5. Announcement appears for current members with optional target date and notification.
6. Ordinary member sees only their own assigned/received tasks in Reports. Admin sees authorized group tasks; Excel/PDF export checked.
7. Two devices: assign, submit, Re-Do, Done. Lock iPhone and verify push, badge, Focus and Scheduled Summary settings.
8. Test old tasks and attachments after role changes. Verify no unauthorized read or write.
