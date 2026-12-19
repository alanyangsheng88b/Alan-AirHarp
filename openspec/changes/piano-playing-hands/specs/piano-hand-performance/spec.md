## ADDED Requirements

### Requirement: Playable detailed hand close-up

The piano studio SHALL render its animated generated hands and SHALL allow switching between an overview and a close-up without changing live key input or asking for camera permission.

#### Scenario: Inspect a held chord

- **WHEN** a user plays a visible chord in the 3D piano and selects 手部特写
- **THEN** the real renderer shows the moving hands from a closer angle, and the same playable keys remain available
- **AND** returning to 全景 does not change the current score or transport

#### Scenario: Preserve 2D piano

- **WHEN** the browser does not support the 3D renderer
- **THEN** the piano keys remain usable and no unsupported camera toggle is offered
