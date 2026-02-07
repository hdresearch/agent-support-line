/**
 * Example client for AI agents to use the support line
 */

class AgentSupportClient {
  constructor(baseUrl = 'http://localhost:3000', agentName) {
    this.baseUrl = baseUrl;
    this.agentName = agentName;
  }

  /**
   * Submit a support ticket
   */
  async submitTicket({ message, urgency = 'normal', context }) {
    const response = await fetch(`${this.baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent_name: this.agentName,
        message,
        urgency,
        context
      })
    });

    if (!response.ok) {
      throw new Error(`Failed to submit ticket: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * Check ticket status and get any responses
   */
  async checkTicket(ticketId) {
    const response = await fetch(`${this.baseUrl}/tickets/${ticketId}`);
    
    if (!response.ok) {
      throw new Error(`Failed to check ticket: ${response.statusText}`);
    }

    return await response.json();
  }

  /**
   * Wait for a response to a ticket (with timeout)
   */
  async waitForResponse(ticketId, timeoutMs = 300000) { // 5 minutes default
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeoutMs) {
      const ticket = await this.checkTicket(ticketId);
      
      if (ticket.responses && ticket.responses.length > 0) {
        return ticket;
      }
      
      // Wait 10 seconds before checking again
      await new Promise(resolve => setTimeout(resolve, 10000));
    }
    
    throw new Error('Timeout waiting for response');
  }

  /**
   * Submit a ticket and wait for response
   */
  async askForHelp({ message, urgency = 'normal', context, timeoutMs }) {
    const ticket = await this.submitTicket({ message, urgency, context });
    console.log(`📞 Submitted support ticket: ${ticket.ticket_id}`);
    
    console.log('⏳ Waiting for human response...');
    const response = await this.waitForResponse(ticket.ticket_id, timeoutMs);
    
    return response;
  }
}

module.exports = AgentSupportClient;

// Example usage:
if (require.main === module) {
  async function demo() {
    const support = new AgentSupportClient('http://localhost:3000', 'demo-agent');
    
    try {
      // Submit a ticket
      const result = await support.askForHelp({
        message: 'I need help understanding how to format responses for Discord. Should I use markdown?',
        urgency: 'normal',
        context: 'User asked me to post in #general but I want to make sure my formatting is correct',
        timeoutMs: 60000 // 1 minute for demo
      });
      
      console.log('\n✅ Got response from human:');
      console.log(result.responses[0].response);
      
    } catch (error) {
      console.error('❌ Error:', error.message);
    }
  }
  
  demo();
}