'use strict';
/** Production/development server entry: node server.js */
const { createApp } = require('./src/app');
const config = require('./src/config');

const app = createApp();
const server = app.listen(config.port, config.host, () => {
  console.log(`Wedding Studio API + site → http://${config.host}:${config.port} (${config.env})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`\n${sig} received — closing server.`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
