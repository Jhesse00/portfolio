const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 4000;

// Serve static files from the public directory with no-cache for instant live updates
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
}));

// Serve src directory for TypeScript files
app.use('/src', express.static(path.join(__dirname, 'src'), {
  setHeaders: (res, filePath) => {
    if (path.extname(filePath) === '.tsx' || path.extname(filePath) === '.ts') {
      res.setHeader('Content-Type', 'application/javascript');
    }
  }
}));

// Telemetry ping endpoint for real browser latency measurement
app.get('/api/ping', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.json({ status: 'ok', timestamp: Date.now() });
});

// Local requests lack Vercel geolocation and correctly return unavailable.
app.get('/api/timezone', require('./api/timezone'));

// Fallback to index.html for client-side routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
