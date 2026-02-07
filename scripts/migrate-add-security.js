const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, '..', 'data', 'support.db');

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
    process.exit(1);
  }
  console.log('Connected to the SQLite database for migration.');
});

// Add security columns to existing tables
db.serialize(() => {
  // Add agent_secret column to tickets table
  db.run(`ALTER TABLE tickets ADD COLUMN agent_secret TEXT`, (err) => {
    if (err && !err.message.includes('duplicate column name')) {
      console.error('Error adding agent_secret column:', err.message);
    } else {
      console.log('Added agent_secret column to tickets table.');
    }
  });

  // Add slack_message_ts column to tickets table for Slack integration
  db.run(`ALTER TABLE tickets ADD COLUMN slack_message_ts TEXT`, (err) => {
    if (err && !err.message.includes('duplicate column name')) {
      console.error('Error adding slack_message_ts column:', err.message);
    } else {
      console.log('Added slack_message_ts column to tickets table.');
    }
  });

  console.log('Migration completed successfully.');
});

db.close((err) => {
  if (err) {
    console.error('Error closing database:', err.message);
  } else {
    console.log('Database connection closed.');
  }
});