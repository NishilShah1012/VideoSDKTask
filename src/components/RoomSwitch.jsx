// RoomSwitch.jsx
import React, { useState, useEffect } from 'react';
import { useMeeting, useParticipant } from '@videosdk.live/react-sdk';
import { getMeetingId } from '../utils/api';

const RoomSwitch = ({ currentMeeting, setCurrentMeeting, authToken, displayName }) => {
  const [roomA, setRoomA] = useState(null);
  const [roomB, setRoomB] = useState(null);
  const [isMediaRelayEnabled, setIsMediaRelayEnabled] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Helper: enable webcam and unmute mic safely with a few retries to tolerate
  // transient 'transport closed' errors from the SDK during quick join/switch.
  const safeEnableMedia = async () => {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        // enableWebcam may return a Promise; we'll call the functions at runtime
        if (typeof enableWebcam === 'function') await enableWebcam();
        // prefer explicit unmuteMic
        if (typeof unmuteMic === 'function') await unmuteMic();
        else if (typeof toggleMic === 'function') toggleMic();
        return; // success
      } catch (err) {
        const msg = String(err?.message || err);
        // If the error looks like a transient transport/websocket issue, retry after delay
        if (msg.toLowerCase().includes('transport closed') && attempt < maxAttempts) {
          await new Promise(r => setTimeout(r, 250 * attempt));
          continue;
        }
        // otherwise rethrow so caller can decide
        throw err;
      }
    }
  };

  const {
  join,
  leave,
  enableWebcam,
    toggleMic,
    // prefer explicit unmute when available
    unmuteMic,
    changeMeeting,
    participants,
    // connections map and connectTo API used for media relay between meetings
    connections,
    connectTo,
    meetingId: sdkMeetingId,  // current meeting id from SDK
  } = useMeeting({
    onMeetingJoined: () => {
      // Avoid referencing possibly-stale local sdkMeetingId variable here.
      console.log('Joined meeting');
      // Try to enable local media safely (may fail if transport not ready). We'll
      // call a resilient helper below that retries briefly on transient transport errors.
      safeEnableMedia().catch((e) => console.warn('safeEnableMedia error on join:', e));
    },
    onMeetingLeft: () => {
      console.log('Left meeting:', sdkMeetingId);
    },
    onError: (error) => {
      console.error('Meeting error:', error);
      alert(error?.message || String(error));
    }
  });

  // Read local participant id from meeting context and probe participant-level API
  // (call useMeeting() again to access localParticipant on the same context)
  const meetingContext = useMeeting();
  const localId = meetingContext?.localParticipant?.id || null;
  const participantHook = useParticipant(localId);
  const participantSwitchTo = participantHook?.switchTo;
  const [devPanelVisible, setDevPanelVisible] = React.useState(false);
  const isDev = process.env.NODE_ENV !== 'production';

  // Keep a small live snapshot for the dev panel
  const devInfo = React.useMemo(() => {
    return {
      meetingId: meetingContext?.meetingId || meetingContext?.meeting?.id || sdkMeetingId || null,
      isMeetingJoined: !!meetingContext?.isMeetingJoined,
      participantsCount: (meetingContext?.participants?.size) || (participants?.size) || 0,
      localParticipantId: localId,
      participantMethods: participantHook ? Object.keys(participantHook).filter(k => typeof participantHook[k] === 'function') : [],
      meetingMethods: meetingContext?.meeting ? Object.keys(meetingContext.meeting).filter(k => typeof meetingContext.meeting[k] === 'function') : [],
    };
  // Keep dependencies limited to primitive/collection values to avoid effect loops
  }, [sdkMeetingId, localId, participantHook, participants, meetingContext?.isMeetingJoined, meetingContext?.meeting, meetingContext?.meetingId, meetingContext?.participants?.size]);

  // Create two meetings up-front using VideoSDK API directly
  useEffect(() => {
    const initializeRooms = async () => {
      try {
        console.log('Requesting room IDs from VideoSDK...');
        // Get two room IDs in parallel using the provided authToken
        const [a, b] = await Promise.all([
          getMeetingId(authToken),
          getMeetingId(authToken)
        ]);

        if (!a || !b) throw new Error('Failed to generate meeting IDs');

        console.log('Room A created with ID:', a);
        console.log('Room B created with ID:', b);

        setRoomA(a);
        setRoomB(b);
      } catch (error) {
        console.error('Error initializing rooms:', error);
        alert(error?.message || 'Failed to create rooms. Check your token/server.');
      } finally {
        setIsLoading(false);
      }
    };

    initializeRooms();
  }, [authToken]); // Re-run if token changes

  // Join helper: set provider meetingId, then call join()
  const joinRoom = async (destId) => {
    if (!destId) {
      alert('Destination meetingId missing.');
      return;
    }
    // Optimistically set provider meetingId so UI updates immediately
    setCurrentMeeting(destId);

    // Wait a microtask to ensure provider re-renders with the new meetingId
    await Promise.resolve();

    await join(); // IMPORTANT: no arguments
    // Give the SDK a short moment to stabilize and then try enabling media
    await new Promise(r => setTimeout(r, 160));
    try { await safeEnableMedia(); } catch (e) { console.warn('safeEnableMedia after join failed:', e); }
    console.log('Successfully joined meeting:', destId);
  };

  // Switch helper: seamless switch without leaving
  const switchRoom = async (destId) => {
    if (!destId) {
      alert('Destination meetingId missing.');
      return;
    }
    if (sdkMeetingId === destId) return;

    console.log('Attempting to switch to meeting:', destId);

    // Optimistic UI: set current meeting immediately, revert on failure
    const prev = currentMeeting;
    setCurrentMeeting(destId);

    // If participant-level seamless switch is available, prefer it (local participant.switchTo)
    if (typeof participantSwitchTo === 'function') {
      try {
        await participantSwitchTo({
          meetingId: destId,
          token: authToken,
          name: displayName,
        });
  try { await safeEnableMedia(); } catch (e) { console.warn('safeEnableMedia after participant.switchTo failed:', e); }
        console.log('Successfully switched (via participant.switchTo) to meeting:', destId);
        return;
      } catch (err) {
        console.warn('participant.switchTo failed, trying changeMeeting/leave+join:', err);
        // revert optimistic UI and continue to other fallbacks
        setCurrentMeeting(prev);
      }
    }

    // If SDK provides a seamless changeMeeting API, use it.
    if (typeof changeMeeting === 'function') {
      try {
        await changeMeeting({
          meetingId: destId,
          token: authToken,
          name: displayName,
        });
  try { await safeEnableMedia(); } catch (e) { console.warn('safeEnableMedia after changeMeeting failed:', e); }
        console.log('Successfully switched (via changeMeeting) to meeting:', destId);
        return;
      } catch (err) {
        console.warn('changeMeeting failed, falling back to leave+join:', err);
        setCurrentMeeting(prev);
        // fall through to leave+join fallback
      }
    }

    // Fallback for SDKs without changeMeeting: leave then join destination
    try {
      console.log('Falling back to leave+join to switch meetings...');
  // leave current meeting first
  await leave();
  // update provider meetingId and join the destination
  setCurrentMeeting(destId);
  // wait a microtask to let provider propagate meetingId
  await Promise.resolve();
  await join();
  try { await new Promise(r => setTimeout(r, 160)); } catch (e) {}
  try { await safeEnableMedia(); } catch (e) { console.warn('safeEnableMedia after fallback join failed:', e); }
  console.log('Successfully switched (via leave+join) to meeting:', destId);
    } catch (err) {
      console.error('Failed to switch meetings with fallback:', err);
      // Try to restore previous meetingId in state for UI consistency
      setCurrentMeeting(sdkMeetingId || null);
      throw err;
    }
  };

  const handleRoomSwitch = async (destId) => {
    try {
      setIsLoading(true);
      console.log('Requested room:', destId);

      if (!destId) throw new Error('Meeting ID is required to join a room');

      if (!sdkMeetingId) {
        // Not in any meeting yet → normal join
        await joinRoom(destId);
      } else if (sdkMeetingId !== destId) {
        // Already in a meeting → seamless switch
        await switchRoom(destId);
      } else {
        console.log('Already in this room.');
      }
    } catch (error) {
      console.error('Failed to switch rooms:', error);
      alert(error?.message || String(error));
      // If something went wrong, keep state consistent
      setCurrentMeeting(sdkMeetingId || null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMediaRelay = async (enable) => {
    // enable: create a connection to the other room so media is relayed
    // disable: close any existing connections
    try {
      if (!sdkMeetingId) {
        alert('You must be in a meeting to enable media relay');
        return;
      }

      if (enable) {
        // choose the other room id to relay to (if available)
        const dest = (sdkMeetingId === roomA) ? roomB : roomA;
        if (!dest) {
          alert('No other room available to relay to');
          return;
        }
        console.log('Starting media relay to meeting:', dest);
        // connectTo API: { meetingId, payload }
        try {
          // Include auth token and display name in payload — some SDK/server setups
          // require a token or identifying info when creating a connection.
          const payload = { token: authToken, name: displayName };
          await connectTo({ meetingId: dest, payload });
          setIsMediaRelayEnabled(true);
          console.log('Media relay started to', dest);
        } catch (err) {
          // Improve logging: some SDK errors are non-enumerable, stringify own properties
          try {
            console.error('connectTo failed:', err, err?.stack, JSON.stringify(err, Object.getOwnPropertyNames(err)));
          } catch (e) {
            console.error('connectTo failed (and failed to stringify):', err);
          }
          alert('Failed to start media relay: ' + (err?.message || String(err)));
        }
      } else {
        // close existing connections
        try {
          if (connections && connections.size > 0) {
            connections.forEach((c) => {
              try { c.close(); } catch (e) { console.warn('Error closing connection', e); }
            });
          }
          setIsMediaRelayEnabled(false);
          console.log('Media relay disabled');
        } catch (err) {
          console.error('Failed to disable media relay:', err);
        }
      }
    } catch (err) {
      console.error('handleMediaRelay error:', err);
    }
  };

  // Debug: dump meeting and participant objects to the console
  const dumpSdkObjects = () => {
    try {
      console.log('--- SDK Meeting Context ---');
      console.log(meetingContext);
      console.log('--- Local Participant Hook ---');
      console.log(participantHook);
      // If meetingContext.meeting exists, also log its methods
      if (meetingContext?.meeting) {
        console.log('--- meeting (methods) ---');
        console.log(Object.keys(meetingContext.meeting).filter(k => typeof meetingContext.meeting[k] === 'function'));
      }
      if (participantHook) {
        console.log('--- participant (methods) ---');
        console.log(Object.keys(participantHook).filter(k => typeof participantHook[k] === 'function'));
      }
      alert('SDK objects dumped to the console. Check DevTools.');
    } catch (err) {
      console.error('Failed to dump SDK objects:', err);
      alert('Failed to dump SDK objects. See console for details.');
    }
  };

  if (isLoading) return <div>Loading...</div>;

  const currentLabel =
    currentMeeting ? (currentMeeting === roomA ? 'Room A' : currentMeeting === roomB ? 'Room B' : currentMeeting) : 'Not joined';

  return (
    <div className="room-switch">
      <h2>Current Room: {currentLabel}</h2>

      <div className="controls">
        <button
          onClick={() => handleRoomSwitch(roomA)}
          disabled={!roomA || currentMeeting === roomA}
        >
          Join Room A
        </button>

        <button
          onClick={() => handleRoomSwitch(roomB)}
          disabled={!roomB || currentMeeting === roomB}
        >
          Join Room B
        </button>

        {isDev && (
          <>
            <button onClick={dumpSdkObjects}>Dump SDK Objects (debug)</button>
            <button onClick={() => setDevPanelVisible(v => !v)}>
              {devPanelVisible ? 'Hide' : 'Show'} Dev Panel
            </button>
          </>
        )}

        <button
          onClick={() => handleMediaRelay(!isMediaRelayEnabled)}
          disabled={!sdkMeetingId}
        >
          {isMediaRelayEnabled ? 'Disable' : 'Enable'} Media Relay
        </button>

        <button
          onClick={async () => { await leave(); setCurrentMeeting(null); }}
          disabled={!sdkMeetingId}
        >
          Leave
        </button>
      </div>

      <div className="participants">
        {Array.from(participants.values()).map((p) => (
          <div key={p.id} className="participant">
            Participant: {p.displayName}
          </div>
        ))}
      </div>

  {isDev && devPanelVisible && (
        <div style={{
          position: 'fixed',
          right: 12,
          top: 80,
          width: 340,
          maxHeight: '60vh',
          overflow: 'auto',
          background: 'rgba(0,0,0,0.85)',
          color: '#fff',
          padding: 12,
          borderRadius: 8,
          fontSize: 12,
          zIndex: 9999
        }}>
          <div style={{marginBottom:8, fontWeight:700}}>Dev Panel (live)</div>
          <div><strong>meetingId:</strong> {devInfo.meetingId || '—'}</div>
          <div><strong>isMeetingJoined:</strong> {String(devInfo.isMeetingJoined)}</div>
          <div><strong>participants:</strong> {devInfo.participantsCount}</div>
          <div><strong>localParticipantId:</strong> {devInfo.localParticipantId || '—'}</div>
          <div style={{marginTop:8}}><strong>participant methods</strong></div>
          <div style={{fontFamily:'monospace', fontSize:11}}>{(devInfo.participantMethods||[]).join(', ') || '—'}</div>
          <div style={{marginTop:8}}><strong>meeting methods</strong></div>
          <div style={{fontFamily:'monospace', fontSize:11}}>{(devInfo.meetingMethods||[]).slice(0,40).join(', ') || '—'}</div>
          <div style={{marginTop:8}}>
            <button onClick={() => { console.log('meetingContext', meetingContext); console.log('participantHook', participantHook); alert('Printed objects to console'); }}>
              Print Full Objects
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoomSwitch;
