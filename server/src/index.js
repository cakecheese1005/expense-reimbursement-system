import { createApp } from './app.js';
import { config } from './config.js';

const app = createApp();

const server = app.listen(
  config.port,
  '0.0.0.0',
  () => {
    console.log(
      `Expense Reimbursement API running on port ${config.port}`
    );

    console.log('Environment:', process.env.NODE_ENV || 'local');
  }
);

// Handle startup errors.
server.on('error', (error) => {
  console.error('Failed to start API server:', error);
  process.exit(1);
});