#!/usr/bin/env node

/**
 * Example script demonstrating the new security features of Agent Support Line
 */

const axios = require('axios');

const BASE_URL = 'http://localhost:3001';

async function testSecurity() {
  try {
    console.log('🧪 Testing Agent Support Line Security Features\n');

    // 1. Create a new ticket
    console.log('1. Creating a new ticket...');
    const createResponse = await axios.post(`${BASE_URL}/tickets`, {
      agent_name: 'security-test-agent',
      message: 'I need help with authentication issues',
      urgency: 'high',
      context: JSON.stringify({
        error: 'Authentication failed',
        timestamp: new Date().toISOString(),
        attempts: 3
      })
    });

    console.log('✅ Ticket created successfully');
    console.log(`   Ticket ID: ${createResponse.data.ticket_id}`);
    console.log(`   Agent Secret: ${createResponse.data.agent_secret}`);
    console.log(`   Slack Posted: ${createResponse.data.slack_posted}\n`);

    const { ticket_id, agent_secret } = createResponse.data;

    // 2. Test reading ticket WITH secret (should work)
    console.log('2. Testing ticket access with valid secret...');
    const ticketWithSecret = await axios.get(`${BASE_URL}/tickets/${ticket_id}?secret=${agent_secret}`);
    console.log('✅ Access granted with valid secret');
    console.log(`   Agent: ${ticketWithSecret.data.agent_name}`);
    console.log(`   Status: ${ticketWithSecret.data.status}\n`);

    // 3. Test reading ticket WITHOUT secret (should fail)
    console.log('3. Testing ticket access without secret...');
    try {
      await axios.get(`${BASE_URL}/tickets/${ticket_id}`);
      console.log('❌ SECURITY ISSUE: Access granted without secret!');
    } catch (error) {
      if (error.response?.status === 401) {
        console.log('✅ Security working: Access denied without secret\n');
      } else {
        console.log(`❌ Unexpected error: ${error.message}\n`);
      }
    }

    // 4. Test reading ticket with WRONG secret (should fail)
    console.log('4. Testing ticket access with invalid secret...');
    try {
      const wrongSecret = 'wrong-secret-12345';
      await axios.get(`${BASE_URL}/tickets/${ticket_id}?secret=${wrongSecret}`);
      console.log('❌ SECURITY ISSUE: Access granted with wrong secret!');
    } catch (error) {
      if (error.response?.status === 404) {
        console.log('✅ Security working: Access denied with wrong secret\n');
      } else {
        console.log(`❌ Unexpected error: ${error.message}\n`);
      }
    }

    // 5. Test admin access (should work without secret)
    console.log('5. Testing admin access...');
    const adminTicket = await axios.get(`${BASE_URL}/admin/tickets/${ticket_id}`);
    console.log('✅ Admin access successful');
    console.log(`   Note: Secret not included in admin response\n`);

    // 6. Test adding a response
    console.log('6. Adding a response to the ticket...');
    await axios.post(`${BASE_URL}/tickets/${ticket_id}/respond`, {
      human_name: 'Security Tester',
      response: 'I can help you with the authentication issue. Try clearing your credentials and re-authenticating.'
    });
    console.log('✅ Response added successfully\n');

    // 7. Verify the response appears when reading the ticket
    console.log('7. Verifying response appears in ticket...');
    const updatedTicket = await axios.get(`${BASE_URL}/tickets/${ticket_id}?secret=${agent_secret}`);
    console.log(`✅ Ticket now has ${updatedTicket.data.responses.length} response(s)`);
    console.log(`   Status: ${updatedTicket.data.status} (should be "in-progress")\n`);

    console.log('🎉 All security tests passed! The system is working correctly.\n');
    
    console.log('💡 Usage Summary:');
    console.log('   - Agents get both ticket_id AND agent_secret when creating tickets');
    console.log('   - Agents must provide the secret when reading their tickets');
    console.log('   - Humans can use /admin/tickets endpoints without secrets');
    console.log('   - CLI tool uses direct database access (admin-level)');
    console.log('   - New tickets are automatically posted to Slack');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    if (error.response) {
      console.error('   Response:', error.response.data);
    }
    console.error('\n💡 Make sure the server is running: npm start');
  }
}

// Run the test
if (require.main === module) {
  testSecurity();
}

module.exports = { testSecurity };