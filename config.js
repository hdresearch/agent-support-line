module.exports = {
  // Slack configuration - set via environment variables
  SLACK_BOT_TOKEN: process.env.SLACK_BOT_TOKEN || '',
  SLACK_CHANNEL_ID: process.env.SLACK_CHANNEL_ID || '',
  
  // Server configuration
  PORT: process.env.PORT || 3001,
  
  // Database configuration
  DB_PATH: process.env.DB_PATH || './data/support.db'
};
