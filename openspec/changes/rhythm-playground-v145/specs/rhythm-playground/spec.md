## ADDED Requirements

### Requirement: Discoverable inline rhythm making

The rhythm workbench SHALL make instrument audition, playback and editing available without a separate page or replacing the existing project. Direct grid edits SHALL be visible, audible when enabled, and reversible via project history.

#### Scenario: Make the first drum hit

- **WHEN** a first-time visitor presses a visible empty drum step
- **THEN** that step is enabled in the current project's visible measure and its instrument can be heard
- **AND** touching it again disables that step; undo restores the prior project state

#### Scenario: Listen without replacing the project

- **WHEN** a visitor auditions an instrument or starts playback from the entry panel
- **THEN** existing notes, cues and mixer configuration SHALL NOT be overwritten

### Requirement: Playback-linked visual cues

The rhythm workbench SHALL show the real playhead and emphasize dispatched rhythm events near the time of their sound, without inventing notes in muted, skipped or canceled positions.

#### Scenario: Pause and respect reduced motion

- **WHEN** the visitor pauses or prefers reduced motion
- **THEN** the live indication SHALL stop with playback; reduced-motion mode retains useful status without flashing effects
