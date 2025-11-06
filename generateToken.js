const JWT = require('jsonwebtoken');

// Replace these with your actual VideoSDK API credentials
const API_KEY = process.env.API_KEY;
const SECRET_KEY = process.env.SECRET_KEY;

const generateToken = () => {
  const payload = {
    apikey: API_KEY,
    permissions: ['allow_join', 'allow_mod'], // Permissions for participants
    version: 2,
    roles: ['CRAWLER'], // Required for room creation
    exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60, // Token expiration time (24 hours)
  };

  const token = JWT.sign(payload, SECRET_KEY, { algorithm: 'HS256' });
  return token;
};

// Generate and print the token
const token = generateToken();
console.log('Generated Token:', token);