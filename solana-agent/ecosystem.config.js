module.exports = {
  apps: [{
    name: 'darth-solana-agent',
    script: 'dist/index.js',
    cwd: __dirname,
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '512M',
    env: {
      NODE_ENV: 'production',
    },
    // Log configuration
    error_file: './logs/error.log',
    out_file: './logs/out.log',
    merge_logs: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    // Restart behavior
    min_uptime: '10s',
    max_restarts: 50,
    restart_delay: 5000,
    exp_backoff_restart_delay: 1000,
    // Graceful shutdown
    kill_timeout: 10000,
    listen_timeout: 10000,
  }],
};
