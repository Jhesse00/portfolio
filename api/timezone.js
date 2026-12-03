module.exports = function timezone(request, response) {
  response.setHeader('Cache-Control', 'private, no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).end();
  }
  // Vercel supplies this from the visitor's public IP, not browser settings.
  const value = request.headers['x-vercel-ip-timezone'];
  let timezone = null;
  if (typeof value === 'string' && value.length > 0 && value.length < 100) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      timezone = value;
    } catch { /* Missing or invalid platform data stays unavailable. */ }
  }
  return response.status(200).json({ timezone });
};
