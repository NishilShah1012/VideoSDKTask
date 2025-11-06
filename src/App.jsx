// App.jsx
import React, { useState } from 'react';
import { MeetingProvider } from '@videosdk.live/react-sdk';
import RoomSwitch from './components/RoomSwitch';
import './App.css';

const App = () => {
  const authToken = process.env.REACT_APP_VIDEOSDK_TOKEN;
  const [currentMeeting, setCurrentMeeting] = useState(null); // lifted up
  const [displayName] = useState('Test User');

  if (!authToken) {
    return (
      <div className="App">
        <h1>Error: Authentication Token Missing</h1>
        <p>Please add your VideoSDK authentication token to the .env file</p>
      </div>
    );
  }

  return (
    <MeetingProvider
      config={{
        // IMPORTANT: meetingId + name must be here for join() to work
        meetingId: currentMeeting,          // null means "not joined yet"
        name: displayName,
        mode: "CONFERENCE",
        micEnabled: true,
        webcamEnabled: true,
        participantId: String(Date.now()),
      }}
      token={authToken}
      joinWithoutUserInteraction={false}
    >
      <div className="App">
        <h1>VideoSDK Room Switch Demo</h1>
        <RoomSwitch
          currentMeeting={currentMeeting}
          setCurrentMeeting={setCurrentMeeting}
          authToken={authToken}
          displayName={displayName}
        />
      </div>
    </MeetingProvider>
  );
};

export default App;
