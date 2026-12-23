// Process entry point: startup side effects + listen. The Express app itself lives
// in app.js so the API tests can import it without binding a port.
require("dotenv").config({ quiet: true });
const fs = require("fs");
const path = require("path");
const logger = require("./utils/logger");
const { app, db, usersCol } = require("./app");

const SEED_FILE = path.join(__dirname, "users.json");

// 🌱 Seed Firestore users collection from the local, untracked users.json on startup (if empty)
async function seedUsersIfEmpty() {
  try {
    const snapshot = await usersCol().limit(1).get();
    if (!snapshot.empty) {
      logger.info("Firestore users collection already seeded — skipping.");
      return;
    }
    if (!fs.existsSync(SEED_FILE)) {
      logger.error("Firestore users collection is empty and no users.json seed file exists — nobody can sign in.");
      return;
    }
    const SEED_USERS = require(SEED_FILE);
    const batch = db.batch();
    for (const [email, role] of Object.entries(SEED_USERS)) {
      batch.set(usersCol().doc(email), { role });
    }
    await batch.commit();
    logger.info(`Firestore users collection seeded with ${Object.keys(SEED_USERS).length} users.`);
  } catch (err) {
    logger.error("Failed to seed Firestore users collection:", err);
  }
}
seedUsersIfEmpty();

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
