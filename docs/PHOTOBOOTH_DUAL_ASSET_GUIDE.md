# CAM. PowerPlay 3.0 — Photobooth Dual-Asset & Video Rendering Engine

This technical guide outlines the architecture and execution mechanics of the **CAM. PowerPlay 3.0 Dual-Asset Engine**, 30 FPS video strip generation, timeout auto-capture resilience, and client exports.

---

## 1. Dual-Asset Pipeline Overview

In modern events, guests expect both:
1. **Artistic Themed Output**: A styled photo strip with curated tone filters (e.g. *B&W Classic*, *Cyan Chill*, *K-Glow*, *Vintage 90s*, *Soft Pastel*), custom headers, and colored borders for social sharing.
2. **Clean Original Assets**: Pristine, unaltered, full-color camera takes for printing, archiving, and personal preservation.

To deliver both without requiring multiple user sessions, the CAM. PowerPlay 3.0 engine generates and preserves **both filtered and clean original variations** for every asset during a single finalization pass:

| Asset Type | Filtered File Name | Clean Original File Name | Description |
| :--- | :--- | :--- | :--- |
| **Composite Strip PNG** | `strip.png` | `strip_original.png` | 300 DPI high-resolution printable layout (1200x3600 px). |
| **Live Video Strip** | `strip.mp4` / `strip.webm` | `strip_original.mp4` | Smooth 30 FPS video strip with animated frame borders. |
| **Animated GIF** | `strip.gif` | `strip_original.gif` | Looping lightweight GIF animation. |
| **Individual Still Take** | `take_0X_filtered.png` | `take_0X.png` | 1080p full resolution photo taken at countdown zero. |
| **Individual Video Clip** | `take_0X_filtered.webm` | `take_0X.webm` | 3-second live video clip recorded during posing. |

---

## 2. 30 FPS Video Strip Rendering & Speed Calibration

### 2.1 The Issue with Virtual-Step Animation
Previous photobooth implementations mapped video frames to arbitrary virtual frame loops (e.g., repeating 10 virtual ticks per cycle), which caused the video strip to play back at 2.5x to 3x normal speed (jerky, erratic motion).

### 2.2 Precise 1.0x Real-Time Synchronization
In `apps/web/lib/photobooth/animatedFrameRenderer.ts`, the renderer dynamically synchronizes the playback time:
```typescript
// Elapsed time in seconds mapped linearly to available recorded video frames
const elapsedSeconds = frameIndex / FPS;
const progress = (elapsedSeconds % loopDurationSeconds) / loopDurationSeconds;

// Exact frame index within each take's recorded frame buffer
const targetFrame = Math.min(
  Math.floor(progress * slotFrames.length),
  slotFrames.length - 1
);
```
- **Frame Rate**: Exactly 30 FPS.
- **Bitrate**: 3.5 to 4.0 Mbps with VP9/H.264 profile encoding.
- **Image Smoothing**: `ctx.imageSmoothingQuality = 'high'` enabled on all canvas operations.
- **Dimensions**: Rendered at full scale with macroblock-8 alignment (width and height divisible by 8) to prevent video player decoding errors.

---

## 3. Countdown Timeout Auto-Capture Resilience

### 3.1 The Problem
In self-service kiosks, participants may look at the camera and pose without clicking the manual capture button before the timer expires. Previously, when the timer reached zero, some systems skipped recording the video clip or failed to synchronize the take with the final strip, resulting in missing slots in the final output.

### 3.2 The Fail-Safe Engine
The CAM. PowerPlay 3.0 state machine guarantees 100% take capture:
1. **Synchronized `capturedTakesRef`**: The active take sequence is held in an atomic React reference (`capturedTakesRef`) independent of UI re-renders.
2. **Auto-Capture Hook**: When `phaseSecondsRemaining === 0`:
   - If the camera is active, it automatically triggers `handleTakeSnapshot(true)`.
   - The live photo recorder automatically flushes its circular frame buffer to compile `videoBlob` and `filteredVideoBlob`.
3. **Emergency Camera Fallback**: In `finalizeAndGenerateQR`:
   - If any take slot is missing (e.g., accidental skip or hardware delay), the engine captures an instantaneous snapshot from the live camera stream to ensure all 4 slots are complete.
4. **On-the-Fly Strip Rendering**: If the canvas had not yet rendered the final PNG, `finalizeAndGenerateQR` synthesizes the composite strip on-the-fly before sending the payload to the API server.

---

## 4. Boomerang & Live Photo Mode

Participants can toggle **Boomerang Mode** in the styling panel:
- **Normal Loop**: Video clips play forward from start to finish and loop back to the beginning.
- **Boomerang (Ping-Pong)**: Frames play forward from $0 \to N$, then reverse smoothly from $N-1 \to 1$ before repeating.
- **Algorithm**:
  ```typescript
  if (isBoomerang) {
    const cycle = Math.floor(elapsedSeconds / halfDuration);
    const subProgress = (elapsedSeconds % halfDuration) / halfDuration;
    const forward = cycle % 2 === 0;
    const actualProgress = forward ? subProgress : 1 - subProgress;
    frameIdx = Math.floor(actualProgress * (totalFrames - 1));
  }
  ```

---

## 5. Instagram Story (9:16) Export Generator

When participants unlock their session in the mobile Claim Vault (`/c/[token]`), they can generate an **Instagram Story 9:16 Poster**:
- **Canvas Resolution**: Exactly $1080 \times 1920$ pixels.
- **Design Elements**:
  - Gradient background using the event's theme palette.
  - Centered composite strip with subtle elevation drop-shadow.
  - CAM. PowerPlay 3.0 header and event metadata wordmark.
  - Single-click download button (`cam-story-YYYY-MM-DD.png`) ready for immediate sharing to Instagram or TikTok.

