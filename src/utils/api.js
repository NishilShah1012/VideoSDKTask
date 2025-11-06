// API endpoints
const VIDEOSDK_API_ENDPOINT = 'https://api.videosdk.live/v2/rooms';

// Utility: delay with exponential backoff
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const backoff = (attempt) => Math.min(1000 * Math.pow(2, attempt), 8000); // 1s, 2s, 4s, 8s max

/**
 * Basic JWT token validation
 * @param {string} token - Token to validate
 * @returns {boolean} True if token has valid JWT format
 */
const isValidJWT = (token) => {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1]));
    if (!payload.exp) return false;
    if (Date.now() >= payload.exp * 1000) return false;
    return true;
  } catch (e) {
    return false;
  }
};

/**
 * Generate a new meeting ID using the VideoSDK API
 * @param {string} [tokenParam] - VideoSDK token. If not provided, will use REACT_APP_VIDEOSDK_TOKEN from env
 * @param {number} [maxRetries=2] - Maximum number of retry attempts for transient errors
 * @returns {Promise<string>} The generated meeting ID
 * @throws {Error} If token is missing or invalid, or if the API call fails
 */
/**
 * Get the authentication token from params or environment
 * @param {string} [tokenParam] - Optional token parameter
 * @returns {string|null} The authentication token or null if not found
 */
const getAuthToken = (tokenParam) => {
  if (tokenParam) return tokenParam;
  return typeof process !== 'undefined' && process.env && process.env.REACT_APP_VIDEOSDK_TOKEN;
};

export const getMeetingId = async (tokenParam, maxRetries = 2) => {
  // Get and validate token
  const token = getAuthToken(tokenParam);

  if (!token) {
    throw new Error(
      'VideoSDK token is missing. Please ensure either:\n' +
      '1. REACT_APP_VIDEOSDK_TOKEN is set in your .env file, or\n' +
      '2. authToken prop is passed to RoomSwitch component'
    );
  }

  if (!isValidJWT(token)) {
    throw new Error(
      'Invalid VideoSDK token format. Token should be a valid JWT.\n' +
      'Get a valid token from: https://app.videosdk.live/'
    );
  }

  // Try to create a meeting with retries for transient errors
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      console.log(`Retrying VideoSDK API (attempt ${attempt}/${maxRetries})...`);
      await delay(backoff(attempt - 1));
    }

    try {
      console.log('Creating meeting with token:', token.substring(0, 10) + '...');
      
      const response = await fetch(VIDEOSDK_API_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token,
        },
      });

      const text = await response.text().catch(() => null);
      let body;
      try { 
        body = text ? JSON.parse(text) : null; 
      } catch (e) { 
        console.error('Failed to parse response:', text);
        body = null;
      }

      if (!response.ok) {
        const errorMessage = `VideoSDK API returned ${response.status} ${response.statusText}${text ? `: ${text}` : ''}`;
        console.error(errorMessage);
        lastError = new Error(errorMessage);
        lastError.status = response.status;
        
        // Don't retry auth failures
        if (response.status === 401 || response.status === 403) {
          throw new Error(`${errorMessage}\nPlease verify your token is valid and not expired.`);
        }
        
        continue; // Retry other errors
      }

      // Try common fields that might contain the room/meeting id
      const meetingId = body?.roomId || body?.id || body?.meetingId || body?.room_id || body?.data?.roomId || null;

      if (!meetingId) {
        console.error('Unexpected response from VideoSDK create room API:', body);
        throw new Error('Failed to parse meeting ID from VideoSDK response. See console for details.');
      }

      console.log('Successfully created meeting:', meetingId);
      return meetingId;
    } catch (error) {
      lastError = error;
      console.error('Error creating meeting:', error.message);
      
      // If it's an auth error, don't retry
      if (error.message.includes('401') || error.message.includes('403')) {
        throw error;
      }
    }
  }

  // If we got here, all retries failed
  console.error('All attempts failed:', lastError.message);
  throw new Error(`Failed to create meeting after ${maxRetries + 1} attempts: ${lastError.message}`);
};