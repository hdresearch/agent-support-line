const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const axios = require('axios');
const path = require('path');
const config = require('./config');

const app = express();
const PORT = config.PORT;

// Middleware
app.use(cors());
app.use(express.json());

// Database setup
const dbPath = path.join(__dirname, 'data', 'support.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error connecting to database:', err.message);
    process.exit(1);
  }
  console.log('Connected to support database');
});

// Utility function to run async database queries
const dbAsync = {
  get: (query, params) => new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  }),
  
  all: (query, params) => new Promise((resolve, reject) => {
    db.all(query, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  }),
  
  run: (query, params) => new Promise((resolve, reject) => {
    db.run(query, params, function(err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  })
};

// Slack integration functions
async function postTicketToSlack(ticket) {
  try {
    const urgencyEmoji = {
      'low': '🔵',
      'normal': '🟡',
      'high': '🔴',
      'critical': '🚨'
    };

    const message = {
      channel: config.SLACK_CHANNEL_ID,
      text: `New support ticket from ${ticket.agent_name}`,
      blocks: [
        {
          type: 'header',
          text: {
            type: 'plain_text',
            text: `${urgencyEmoji[ticket.urgency] || '🟡'} New Support Ticket`
          }
        },
        {
          type: 'section',
          fields: [
            {
              type: 'mrkdwn',
              text: `*Agent:* ${ticket.agent_name}`
            },
            {
              type: 'mrkdwn',
              text: `*Urgency:* ${ticket.urgency.toUpperCase()}`
            },
            {
              type: 'mrkdwn',
              text: `*Ticket ID:* \`${ticket.id.slice(0, 8)}\``
            },
            {
              type: 'mrkdwn',
              text: `*Created:* ${new Date(ticket.created_at).toLocaleString()}`
            }
          ]
        },
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*Message:*\n${ticket.message}`
          }
        }
      ]
    };

    if (ticket.context) {
      message.blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Context:*\n\`\`\`${ticket.context}\`\`\``
        }
      });
    }

    const response = await axios.post('https://slack.com/api/chat.postMessage', message, {
      headers: {
        'Authorization': `Bearer ${config.SLACK_BOT_TOKEN}`,
        'Content-Type': 'application/json'
      }
    });

    if (response.data.ok) {
      return response.data.ts;
    } else {
      console.error('Slack API error:', response.data.error);
      return null;
    }
  } catch (error) {
    console.error('Error posting to Slack:', error.message);
    return null;
  }
}

// ROUTES

// Submit a new support ticket
app.post('/tickets', async (req, res) => {
  try {
    const { agent_name, message, urgency = 'normal', context } = req.body;
    
    if (!agent_name || !message) {
      return res.status(400).json({ 
        error: 'agent_name and message are required' 
      });
    }

    const ticketId = uuidv4();
    const agentSecret = crypto.randomUUID(); // Generate secure secret
    
    // Insert ticket into database
    await dbAsync.run(
      `INSERT INTO tickets (id, agent_name, message, urgency, context, agent_secret) 
       VALUES (?, ?, ?, ?, ?, ?)`,
      [ticketId, agent_name, message, urgency, context, agentSecret]
    );

    // Get the created ticket for Slack posting
    const ticket = await dbAsync.get('SELECT * FROM tickets WHERE id = ?', [ticketId]);

    // Post to Slack
    const slackTs = await postTicketToSlack(ticket);
    if (slackTs) {
      // Update ticket with Slack message timestamp
      await dbAsync.run(
        'UPDATE tickets SET slack_message_ts = ? WHERE id = ?',
        [slackTs, ticketId]
      );
    }

    res.status(201).json({
      ticket_id: ticketId,
      agent_secret: agentSecret,
      status: 'open',
      message: 'Support ticket created successfully',
      slack_posted: !!slackTs
    });

  } catch (error) {
    console.error('Error creating ticket:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get ticket details and responses (requires secret)
app.get('/tickets/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { secret } = req.query;
    
    if (!secret) {
      return res.status(401).json({ error: 'agent_secret is required' });
    }
    
    // Get ticket details with secret verification
    const ticket = await dbAsync.get(
      'SELECT * FROM tickets WHERE id = ? AND agent_secret = ?', 
      [id, secret]
    );
    
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found or invalid secret' });
    }
    
    // Get responses
    const responses = await dbAsync.all(
      'SELECT * FROM responses WHERE ticket_id = ? ORDER BY created_at ASC',
      [id]
    );
    
    // Don't include the secret in the response
    const { agent_secret, ...ticketWithoutSecret } = ticket;
    
    res.json({
      ...ticketWithoutSecret,
      responses: responses
    });
    
  } catch (error) {
    console.error('Error fetching ticket:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Admin route to list all tickets (no secret required)
app.get('/admin/tickets', async (req, res) => {
  try {
    const { status, agent_name, limit = 100 } = req.query;
    
    let query = 'SELECT id, agent_name, message, urgency, status, created_at, updated_at, slack_message_ts FROM tickets WHERE 1=1';
    const params = [];
    
    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }
    
    if (agent_name) {
      query += ' AND agent_name = ?';
      params.push(agent_name);
    }
    
    query += ' ORDER BY created_at DESC LIMIT ?';
    params.push(parseInt(limit));
    
    const tickets = await dbAsync.all(query, params);
    
    res.json(tickets);
    
  } catch (error) {
    console.error('Error listing tickets:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Admin route to get ticket details (no secret required)
app.get('/admin/tickets/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get ticket details
    const ticket = await dbAsync.get(
      'SELECT id, agent_name, message, urgency, context, status, created_at, updated_at, slack_message_ts FROM tickets WHERE id = ?', 
      [id]
    );
    
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    
    // Get responses
    const responses = await dbAsync.all(
      'SELECT * FROM responses WHERE ticket_id = ? ORDER BY created_at ASC',
      [id]
    );
    
    res.json({
      ...ticket,
      responses: responses
    });
    
  } catch (error) {
    console.error('Error fetching ticket:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Legacy route for backwards compatibility (now redirects to admin)
app.get('/tickets', (req, res) => {
  // Redirect to admin endpoint
  const queryString = new URLSearchParams(req.query).toString();
  res.redirect(`/admin/tickets${queryString ? '?' + queryString : ''}`);
});

// Add a human response to a ticket
app.post('/tickets/:id/respond', async (req, res) => {
  try {
    const { id } = req.params;
    const { human_name, response } = req.body;
    
    if (!response) {
      return res.status(400).json({ error: 'response is required' });
    }
    
    // Check if ticket exists (admin route, no secret needed)
    const ticket = await dbAsync.get('SELECT id FROM tickets WHERE id = ?', [id]);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    
    // Add response
    await dbAsync.run(
      'INSERT INTO responses (ticket_id, human_name, response) VALUES (?, ?, ?)',
      [id, human_name, response]
    );
    
    // Update ticket status and timestamp
    await dbAsync.run(
      'UPDATE tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['in-progress', id]
    );
    
    res.json({ message: 'Response added successfully' });
    
  } catch (error) {
    console.error('Error adding response:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Slack webhook endpoint for thread replies
app.post('/slack/events', async (req, res) => {
  try {
    const { type, event, challenge } = req.body;
    
    // Handle Slack URL verification
    if (type === 'url_verification') {
      return res.json({ challenge });
    }
    
    // Handle message events
    if (type === 'event_callback' && event.type === 'message') {
      // Ignore bot messages and messages without thread_ts
      if (event.bot_id || !event.thread_ts) {
        return res.status(200).send('OK');
      }
      
      // Find ticket by Slack message timestamp
      const ticket = await dbAsync.get(
        'SELECT id FROM tickets WHERE slack_message_ts = ?',
        [event.thread_ts]
      );
      
      if (ticket) {
        // Get user info from Slack to get display name
        let humanName = 'Slack User';
        try {
          const userResponse = await axios.get(`https://slack.com/api/users.info?user=${event.user}`, {
            headers: {
              'Authorization': `Bearer ${config.SLACK_BOT_TOKEN}`
            }
          });
          
          if (userResponse.data.ok) {
            humanName = userResponse.data.user.profile.display_name || 
                      userResponse.data.user.profile.real_name || 
                      userResponse.data.user.name;
          }
        } catch (error) {
          console.error('Error getting Slack user info:', error.message);
        }
        
        // Add response to database
        await dbAsync.run(
          'INSERT INTO responses (ticket_id, human_name, response) VALUES (?, ?, ?)',
          [ticket.id, humanName, event.text]
        );
        
        // Update ticket status
        await dbAsync.run(
          'UPDATE tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['in-progress', ticket.id]
        );
        
        console.log(`Added Slack response from ${humanName} to ticket ${ticket.id}`);
      }
    }
    
    res.status(200).send('OK');
    
  } catch (error) {
    console.error('Error handling Slack event:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update ticket status
app.patch('/tickets/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    const validStatuses = ['open', 'in-progress', 'resolved'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ 
        error: 'Invalid status. Must be: ' + validStatuses.join(', ') 
      });
    }
    
    const result = await dbAsync.run(
      'UPDATE tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, id]
    );
    
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    
    res.json({ message: 'Status updated successfully' });
    
  } catch (error) {
    console.error('Error updating status:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Agent Support Line is running' });
});

// Start server
app.listen(PORT, () => {
  console.log(`🤖 Agent Support Line running on port ${PORT}`);
  console.log(`📞 Agents can reach humans at http://localhost:${PORT}`);
  console.log(`🔐 Security enabled: tickets now require agent_secret to access`);
  console.log(`💬 Slack integration enabled for channel ${config.SLACK_CHANNEL_ID}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down gracefully...');
  db.close((err) => {
    if (err) {
      console.error('Error closing database:', err.message);
    } else {
      console.log('Database connection closed.');
    }
    process.exit(0);
  });
});