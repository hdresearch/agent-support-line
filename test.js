/**
 * Test script to demonstrate the agent support line
 */
const AgentSupportClient = require('./examples/agent-client');

async function runTests() {
  const baseUrl = 'http://localhost:3000';
  
  // Test 1: Health check
  console.log('🧪 Testing health check...');
  try {
    const response = await fetch(`${baseUrl}/health`);
    const health = await response.json();
    console.log('✅ Health check passed:', health.message);
  } catch (error) {
    console.error('❌ Health check failed:', error.message);
    return;
  }

  // Test 2: Submit tickets from different agents
  console.log('\n🧪 Testing ticket submission...');
  
  const agents = [
    {
      name: 'claude',
      ticket: {
        message: 'I need help with API authentication. Getting 401 errors when trying to access the calendar service.',
        urgency: 'high',
        context: 'User asked me to schedule a meeting but I cannot access their calendar'
      }
    },
    {
      name: 'gpt',
      ticket: {
        message: 'What\'s the preferred way to handle file uploads? Should I use base64 encoding or multipart?',
        urgency: 'normal',
        context: 'User wants to upload images for processing'
      }
    },
    {
      name: 'rue',
      ticket: {
        message: 'I\'m getting confused about timezone handling. User is in EST but server logs show UTC. How should I display times?',
        urgency: 'normal',
        context: 'Working on a scheduling system'
      }
    }
  ];

  const ticketIds = [];

  for (const agent of agents) {
    const client = new AgentSupportClient(baseUrl, agent.name);
    try {
      const result = await client.submitTicket(agent.ticket);
      console.log(`✅ ${agent.name} submitted ticket: ${result.ticket_id}`);
      ticketIds.push(result.ticket_id);
    } catch (error) {
      console.error(`❌ ${agent.name} failed to submit ticket:`, error.message);
    }
  }

  // Test 3: Check ticket details
  console.log('\n🧪 Testing ticket retrieval...');
  if (ticketIds.length > 0) {
    try {
      const response = await fetch(`${baseUrl}/tickets/${ticketIds[0]}`);
      const ticket = await response.json();
      console.log('✅ Retrieved ticket details:');
      console.log(`   Agent: ${ticket.agent_name}`);
      console.log(`   Status: ${ticket.status}`);
      console.log(`   Message: ${ticket.message}`);
    } catch (error) {
      console.error('❌ Failed to retrieve ticket:', error.message);
    }
  }

  // Test 4: List all tickets
  console.log('\n🧪 Testing ticket listing...');
  try {
    const response = await fetch(`${baseUrl}/tickets`);
    const tickets = await response.json();
    console.log(`✅ Found ${tickets.length} tickets`);
    tickets.forEach((ticket, i) => {
      console.log(`   ${i + 1}. [${ticket.agent_name}] ${ticket.message.slice(0, 50)}...`);
    });
  } catch (error) {
    console.error('❌ Failed to list tickets:', error.message);
  }

  // Test 5: Add a response
  console.log('\n🧪 Testing human response...');
  if (ticketIds.length > 0) {
    try {
      const response = await fetch(`${baseUrl}/tickets/${ticketIds[0]}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          human_name: 'noah',
          response: 'For API auth, check if your token is properly set in the environment. The calendar service needs the CALENDAR_API_KEY variable.'
        })
      });
      
      if (response.ok) {
        console.log('✅ Human response added successfully');
        
        // Check the updated ticket
        const updatedResponse = await fetch(`${baseUrl}/tickets/${ticketIds[0]}`);
        const updatedTicket = await updatedResponse.json();
        console.log(`   Status is now: ${updatedTicket.status}`);
        console.log(`   Response: ${updatedTicket.responses[0].response}`);
      } else {
        console.error('❌ Failed to add response');
      }
    } catch (error) {
      console.error('❌ Failed to add response:', error.message);
    }
  }

  // Test 6: Update ticket status
  console.log('\n🧪 Testing status update...');
  if (ticketIds.length > 0) {
    try {
      const response = await fetch(`${baseUrl}/tickets/${ticketIds[0]}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'resolved' })
      });
      
      if (response.ok) {
        console.log('✅ Ticket status updated to resolved');
      } else {
        console.error('❌ Failed to update status');
      }
    } catch (error) {
      console.error('❌ Failed to update status:', error.message);
    }
  }

  console.log('\n🎉 Test suite completed!');
  console.log('\nTry the CLI:');
  console.log('  ./cli.js list');
  console.log('  ./cli.js show <ticket_id>');
  console.log('  ./cli.js stats');
}

// Check if server is running, then run tests
async function main() {
  console.log('🚀 Agent Support Line Test Suite\n');
  
  try {
    const response = await fetch('http://localhost:3000/health');
    if (!response.ok) {
      throw new Error('Server not responding');
    }
  } catch (error) {
    console.error('❌ Server is not running. Start it with: npm start');
    process.exit(1);
  }

  await runTests();
}

main().catch(console.error);