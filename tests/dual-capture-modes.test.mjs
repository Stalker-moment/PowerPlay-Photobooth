import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

test('1. Model 1 Burst Capture Engine: Free shutter, 60s timer, auto-burst, and 120s preview curation', () => {
  const boothPath = path.join(projectRoot, 'apps/web/components/CamBoothModal.tsx');
  assert.ok(fs.existsSync(boothPath), 'CamBoothModal.tsx must exist');
  const content = fs.readFileSync(boothPath, 'utf8');

  // Verify mode prop and default
  assert.ok(content.includes("mode?: 'MODEL_1' | 'MODEL_2'"), 'CamBoothModal must declare mode prop');
  assert.ok(content.includes("mode = 'MODEL_1'"), 'CamBoothModal must default to MODEL_1');

  // Verify Phase 1 & Phase 2 timers for Model 1
  assert.ok(content.includes("mode === 'MODEL_1' ? 60 : 180"), 'Phase 1 timer must be 60s for Model 1 vs 180s for Model 2');
  assert.ok(content.includes("mode === 'MODEL_1' ? 120 : 90"), 'Phase 2 timer must be 120s for Model 1 vs 90s for Model 2');

  // Verify Model 1 capture controls
  assert.ok(content.includes('startModel1BurstCapture'), 'Must implement startModel1BurstCapture');
  assert.ok(content.includes('snapPhotoModel1'), 'Must implement snapPhotoModel1 for instant burst capture');
  assert.ok(content.includes('toggleAutoBurst'), 'Must implement toggleAutoBurst for 4s interval shutter');
  assert.ok(content.includes('finishModel1Capture'), 'Must implement finishModel1Capture to transition to preview');

  // Verify Spacebar keyboard shortcut for rapid snapping
  assert.ok(content.includes("e.code === 'Space'") && content.includes('snapPhotoModel1()'), 'Spacebar keydown listener must trigger snapPhotoModel1');

  // Verify real-time horizontal thumbnail tray
  assert.ok(content.includes('rawCapturedShots.map') && content.includes('foto terambil'), 'Must render live thumbnail tray of captured takes');
});

test('2. Model 2 Fixed-Slot Guided Engine: Upfront layout, retake cards, and slot-by-slot progression', () => {
  const boothPath = path.join(projectRoot, 'apps/web/components/CamBoothModal.tsx');
  const content = fs.readFileSync(boothPath, 'utf8');

  // Verify layout selection upfront in configure step for Model 2
  assert.ok(content.includes("mode === 'MODEL_2'") && content.includes('1. Format Layout'), 'Model 2 must provide upfront format layout selection');
  assert.ok(content.includes('totalShotsRequired'), 'Model 2 must compute required shot count based on layout');

  // Verify 3s countdown and step flow
  assert.ok(content.includes('triggerCountdown'), 'Must implement 3-second countdown before each shot');
  assert.ok(content.includes("step === 'confirm-shot'"), 'Must route each shot through confirm-shot review step');

  // Verify Retake vs Confirm buttons
  assert.ok(content.includes('handleRetakeCurrentShot'), 'Must implement handleRetakeCurrentShot for retaking unsatisfactory poses');
  assert.ok(content.includes('handleConfirmCurrentShot'), 'Must implement handleConfirmCurrentShot for advancing to next shot or finish');
  assert.ok(content.includes('finishAndOpenCustomizer'), 'Must finish and open customizer after all required shots');
});

test('3. End-of-Session Customization & Slot Curation for Both Models', () => {
  const boothPath = path.join(projectRoot, 'apps/web/components/CamBoothModal.tsx');
  const content = fs.readFileSync(boothPath, 'utf8');

  // Frame styling at the end (preview step)
  assert.ok(content.includes("activeCustomTab === 'frame'"), 'Preview step must provide frame theme tab');
  assert.ok(content.includes('stylePicker') && content.includes('BOOTH_STYLES'), 'Must render 8 CAM. frame stories at the end');
  assert.ok(content.includes('FRAME_COLORS'), 'Must render frame color palette at the end');

  // Slot curation & reordering from photo pool in adjust tab
  assert.ok(content.includes('handleAssignShotToSlot'), 'Must support assigning any photo from pool into selected slot');
  assert.ok(content.includes('handleAutoFillShots'), 'Must support quick auto-fill / randomize photos into slots');
  assert.ok(content.includes('handleChangeLayout'), 'Model 1 must support switching layout in Phase 2 preview');
  assert.ok(content.includes('handleMoveShot'), 'Must support reordering slot sequences earlier or later');

  // Studio filters and stickers
  assert.ok(content.includes("activeCustomTab === 'filter'") && content.includes('FILTERS'), 'Must provide studio tone filters');
  assert.ok(content.includes("activeCustomTab === 'stickers'") && content.includes('handleStickerPointerDown'), 'Must provide interactive draggable stickers');
});

test('4. System & Database Support for Default Booth Mode Configuration', () => {
  const schemaPath = path.join(projectRoot, 'apps/api/prisma/schema.prisma');
  const schemaContent = fs.readFileSync(schemaPath, 'utf8');
  assert.ok(schemaContent.includes('defaultMode') && schemaContent.includes('default_mode'), 'Prisma schema must declare defaultMode in BoothTemplate');

  const eventsRoutePath = path.join(projectRoot, 'apps/api/src/routes/events.ts');
  const eventsRouteContent = fs.readFileSync(eventsRoutePath, 'utf8');
  assert.ok(eventsRouteContent.includes('defaultMode'), 'events.ts template route must handle defaultMode');
  assert.ok(eventsRouteContent.includes('validDefaultMode'), 'events.ts must validate defaultMode as MODEL_1 or MODEL_2');

  const designsPath = path.join(projectRoot, 'apps/web/lib/photobooth/designs.ts');
  const designsContent = fs.readFileSync(designsPath, 'utf8');
  assert.ok(designsContent.includes('defaultMode'), 'designs.ts EventBoothTemplate must include defaultMode field');
});

