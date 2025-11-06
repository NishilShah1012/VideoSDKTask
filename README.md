# VideoSDK Room Switch Demo

A small React demo that demonstrates switching between two rooms using VideoSDK and an optional Media Relay mode to bridge media between rooms.

## Contents

- Project setup
- How room switching is implemented
- Media Relay: what it does and how it's used here
- Limitations, challenges, and differences between normal switching and media-relay switching

## Project setup

1. Clone or copy the repo to your machine:
   - This project root is assumed to be `d:\Nishil\Webdevelopment\VideoSDK Task`.

2. Install dependencies:
```bash
npm install
```

3. Add environment variables:
   - Create a `.env` file at the project root and add:
```
REACT_APP_VIDEOSDK_TOKEN=your_auth_token_here
```
   - Replace `your_auth_token_here` with a valid VideoSDK token from your VideoSDK dashboard.

4. Run the app in development:
```bash
npm start 
```

## How room switching is implemented

This app exposes two core flows for moving a participant between rooms:

1. Normal switching (default)
   - The client stops publishing to the current room, leaves it, then joins the target room.
   - Local media tracks (camera/microphone) are usually re-attached or re-published after joining the new room.
   - This is implemented by:
     - Calling leaveRoom()/room.disconnect() on the current room instance.
     - Creating or re-using a new room instance for the target room and calling joinRoom().
     - Re-publishing or attaching previously-captured local tracks to the newly joined room.

2. Seamless switch via media relay (optional)
   - The client establishes or requests a relay between Room A and Room B so media can be forwarded without the client fully leaving one room before joining the other.
   - The app coordinates relay start/stop and manages publication/subscription states so the participant appears in both rooms briefly, or media is forwarded from one room to the other.
   - Implementation notes:
     - The UI includes controls to enable/disable media relay.
     - When enabling relay, the app calls the VideoSDK media-relay APIs (or a server helper that performs the relay) to forward the participant's tracks between rooms.
     - Local track publishing logic is updated so the client may unpublish from one room only after the relay is confirmed, minimizing interruption.

Files that drive this behavior:
- src/App.tsx — App-level provider and token setup.
- src/components/RoomSwitch.tsx — Core logic for joining, leaving, switching rooms, and toggling media relay.

## Media Relay — explanation and usage in this demo

What Media Relay does:
- Media Relay is a mechanism to forward or duplicate media streams between separate rooms (sessions) at the server/SFU level so that participants in Room A can be heard/seen in Room B without the publisher having to re-publish directly into Room B.

How it’s used in this demo:
- The demo offers a toggle to enable media relay when switching rooms. When enabled:
  - The app requests the server or VideoSDK to relay the participant’s published tracks from the source room to the target room.
  - The participant may remain connected to both rooms (or maintain the source publish while relay forwards to target) to reduce reconnection interruptions.
  - The UI waits until the relay is confirmed before tearing down the old publish path.

When to use media relay:
- When you need minimal interruption for a participant moving between rooms.
- When you want to avoid the user re-negotiating or re-publishing media on each room join.
- When you need server-side forwarding for multi-room topologies (e.g., broadcasting a speaker into many rooms).

## Limitations, challenges, and differences

Normal switching (leave then join)
- Simpler to implement.
- Causes a small interruption: leaving and re-joining will trigger re-negotiation and possible transient media loss.
- Lower server complexity and lower overall server-side bandwidth (no duplicate forwarding).
- Works reliably with basic VideoSDK usage and when short interruptions are acceptable.

Media relay switching
- Lower perceived interruption because media is forwarded at the server/SFU level while the client transitions.
- Requires server/SFU support or VideoSDK media-relay features — not all plans or deployments may permit this.
- Higher server-side bandwidth (media is forwarded/duplicated).
- More complex: must manage relay lifecycle, permissions, and potential synchronization issues.
- Can introduce echo/loop issues if the same audio is routed back into a room without proper echo suppression.
- May require additional token/permission handling for cross-room operations.

Common challenges regardless of approach
- Token expiry and re-authentication during a switch.
- Device/browser permissions (camera/mic) and re-acquisition on re-join.
- Network bandwidth and CPU constraints when publishing to multiple rooms simultaneously.
- Handling participant state (e.g., tracks, metadata) consistently across rooms.
- Ensuring proper cleanup to avoid orphaned tracks or duplicate subscriptions.

## Tips and best practices
- Prefer normal switching when short interruptions are acceptable and simplicity is preferred.
- Use media relay when user experience demands minimal interruption and server infrastructure supports it.
- Always confirm relays before unpublishing tracks on the source room.
- Test on representative network conditions and browsers to validate behavior and audio/video sync.

## Where to look in the code
- src/components/RoomSwitch.tsx — switching and relay toggle logic.
- src/App.tsx — token/provider and global app wiring.

## License / Notes
- This demo focuses on illustrating switching patterns. For production, handle errors, reconnection, and token refresh flows robustly.
- See VideoSDK official docs for exact media-relay API details and limits.