// Longest text the app saves. Keep in step with firebase/firestore.rules, which
// rejects anything longer.
export const MAX_NAME_LENGTH = 200; // entry name and receipt merchant
export const MAX_DESCRIPTION_LENGTH = 1000;
export const MAX_AMOUNT = 1000000000;
export const MAX_OCR_TEXT_LENGTH = 50000;
