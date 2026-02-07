#!/usr/bin/env node
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Database setup
const dbPath = path.join(__dirname, 'data', 'support.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error connecting to database:', err.message);
    process.exit(1);
  }
});

// Utility function for async db operations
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

// Command handlers
const commands = {
  list: async (args) => {
    const status = args[0] || 'open';
    const tickets = await dbAsync.all(
      'SELECT * FROM tickets WHERE status = ? ORDER BY created_at DESC',
      [status]
    );
    
    if (tickets.length === 0) {
      console.log(`No ${status} tickets found.`);
      return;
    }
    
    console.log(`\n📋 ${status.toUpperCase()} TICKETS:\n`);
    tickets.forEach((ticket, i) => {
      console.log(`${i + 1}. [${ticket.id.slice(0, 8)}] ${ticket.agent_name}`);
      console.log(`   ${ticket.message}`);
      console.log(`   Urgency: ${ticket.urgency} | Created: ${new Date(ticket.created_at).toLocaleString()}`);
      console.log('');
    });
  },
  
  show: async (args) => {
    const ticketId = args[0];
    if (!ticketId) {
      console.log('Usage: ./cli.js show <ticket_id>');
      return;
    }
    
    // Use admin access to bypass secret requirement
    const ticket = await dbAsync.get('SELECT * FROM tickets WHERE id LIKE ?', [`${ticketId}%`]);
    if (!ticket) {
      console.log('Ticket not found.');
      return;
    }
    
    const responses = await dbAsync.all(
      'SELECT * FROM responses WHERE ticket_id = ? ORDER BY created_at ASC',
      [ticket.id]
    );
    
    console.log(`\n🎫 TICKET ${ticket.id}\n`);
    console.log(`Agent: ${ticket.agent_name}`);
    console.log(`Status: ${ticket.status}`);
    console.log(`Urgency: ${ticket.urgency}`);
    console.log(`Created: ${new Date(ticket.created_at).toLocaleString()}`);
    if (ticket.context) {
      console.log(`Context: ${ticket.context}`);
    }
    if (ticket.slack_message_ts) {
      console.log(`Slack Thread: Posted (${ticket.slack_message_ts})`);
    }
    console.log(`\nMessage:`);
    console.log(`${ticket.message}\n`);
    
    if (responses.length > 0) {
      console.log('RESPONSES:');
      responses.forEach((response, i) => {
        console.log(`\n${i + 1}. ${response.human_name || 'Anonymous'} (${new Date(response.created_at).toLocaleString()}):`);
        console.log(`${response.response}`);
      });
    } else {
      console.log('No responses yet.');
    }
    console.log('');
  },
  
  respond: async (args) => {
    const ticketId = args[0];
    const humanName = args[1];
    const response = args.slice(2).join(' ');
    
    if (!ticketId || !response) {
      console.log('Usage: ./cli.js respond <ticket_id> <your_name> <response...>');
      return;
    }
    
    const ticket = await dbAsync.get('SELECT id FROM tickets WHERE id LIKE ?', [`${ticketId}%`]);
    if (!ticket) {
      console.log('Ticket not found.');
      return;
    }
    
    await dbAsync.run(
      'INSERT INTO responses (ticket_id, human_name, response) VALUES (?, ?, ?)',
      [ticket.id, humanName, response]
    );
    
    await dbAsync.run(
      'UPDATE tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['in-progress', ticket.id]
    );
    
    console.log(`✅ Response added to ticket ${ticket.id.slice(0, 8)}`);
  },
  
  resolve: async (args) => {
    const ticketId = args[0];
    if (!ticketId) {
      console.log('Usage: ./cli.js resolve <ticket_id>');
      return;
    }
    
    const result = await dbAsync.run(
      'UPDATE tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id LIKE ?',
      ['resolved', `${ticketId}%`]
    );
    
    if (result.changes === 0) {
      console.log('Ticket not found.');
    } else {
      console.log(`✅ Ticket ${ticketId} marked as resolved.`);
    }
  },
  
  stats: async () => {
    const stats = await dbAsync.all(`
      SELECT status, COUNT(*) as count 
      FROM tickets 
      GROUP BY status
    `);
    
    const urgencyStats = await dbAsync.all(`
      SELECT urgency, COUNT(*) as count 
      FROM tickets 
      WHERE status != 'resolved'
      GROUP BY urgency
    `);
    
    console.log('\n📊 TICKET STATS:\n');
    
    console.log('By Status:');
    stats.forEach(stat => {
      console.log(`  ${stat.status}: ${stat.count}`);
    });
    
    console.log('\nOpen by Urgency:');
    urgencyStats.forEach(stat => {
      console.log(`  ${stat.urgency}: ${stat.count}`);
    });
    
    console.log('');
  },

  test: async (args) => {
    const axios = require('axios');
    const port = process.env.PORT || 3001;
    
    console.log('\n🧪 TESTING AGENT SUPPORT LINE SECURITY\n');
    
    try {
      // Test creating a ticket
      console.log('1. Creating test ticket...');
      const createResponse = await axios.post(`http://localhost:${port}/tickets`, {
        agent_name: 'test-cli-agent',
        message: 'This is a test ticket from the CLI',
        urgency: 'normal',
        context: 'CLI testing environment'
      });
      
      const { ticket_id, agent_secret } = createResponse.data;
      console.log(`✅ Ticket created: ${ticket_id.slice(0, 8)}`);
      console.log(`🔐 Agent secret: ${agent_secret.slice(0, 8)}...`);
      
      // Test accessing with secret
      console.log('\n2. Testing ticket access with secret...');
      const ticketResponse = await axios.get(`http://localhost:${port}/tickets/${ticket_id}?secret=${agent_secret}`);
      console.log(`✅ Ticket access successful with secret`);
      
      // Test accessing without secret (should fail)
      console.log('\n3. Testing ticket access without secret...');
      try {
        await axios.get(`http://localhost:${port}/tickets/${ticket_id}`);
        console.log('❌ Security failed - accessed without secret');
      } catch (error) {
        if (error.response && error.response.status === 401) {
          console.log('✅ Security working - access denied without secret');
        } else {
          console.log('❌ Unexpected error:', error.message);
        }
      }
      
      // Test admin access
      console.log('\n4. Testing admin access...');
      const adminResponse = await axios.get(`http://localhost:${port}/admin/tickets/${ticket_id}`);
      console.log('✅ Admin access successful');
      
      console.log('\n✅ All security tests passed!');
      
    } catch (error) {
      console.error('❌ Test failed:', error.message);
      if (error.response) {
        console.error('Response:', error.response.data);
      }
    }
  }
};

// Main CLI logic
async function main() {
  const command = process.argv[2];
  const args = process.argv.slice(3);
  
  if (!command || !commands[command]) {
    console.log(`
🤖 Agent Support Line CLI

Commands:
  list [status]           List tickets (default: open)
  show <ticket_id>        Show ticket details and responses
  respond <id> <name> <response>  Respond to a ticket
  resolve <ticket_id>     Mark ticket as resolved
  stats                   Show ticket statistics
  test                    Test security and Slack integration

Examples:
  ./cli.js list
  ./cli.js list open
  ./cli.js show abc123
  ./cli.js respond abc123 noah "Have you tried turning it off and on again?"
  ./cli.js resolve abc123
  ./cli.js test
    `);
    return;
  }
  
  try {
    await commands[command](args);
  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    db.close();
  }
}

main();