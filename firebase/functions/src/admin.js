const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp();

const db = getFirestore();

// Receipt photos are uploaded to Storage by the browser, under the limits in
// ../storage.rules, so the backend needs no Storage access.
module.exports = { db };
