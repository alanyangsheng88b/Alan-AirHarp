## ADDED Requirements

### Requirement: Five live workspaces
The default entry SHALL provide gesture, piano, rhythm, sound, and visual workspaces. Their tools SHALL operate on the existing instruments and editors rather than a second page or a static mockup.

#### Scenario: Reach an old instrument from the new navigation
- **WHEN** a user chooses Gesture and then Music Drawing
- **THEN** the original drawing canvas appears and accepts input
- **AND** the browser history can restore the previous workspace

### Requirement: Prior user projects and inputs remain supported
The new shell SHALL retain legacy tools and project/preset importers. Initial navigation SHALL NOT require camera permission. Keyboard and touch SHALL remain usable.

#### Scenario: Piano remains playable without granting access
- **WHEN** a player opens the piano link without accepting camera permission
- **THEN** the keyboard and 2D fallback stay usable
- **AND** MIDI recording and export use the same score and note events

### Requirement: Validate instrument behavior
The release SHALL validate onset before pointer-up in live drawing, verify hand occlusion with repeatable synthetic cases, and use an independent private preview. Automated synthetic-frame and software-render results SHALL NOT be reported as physical device results.

#### Scenario: A player draws a hold gesture
- **WHEN** a player drags a line in live mode
- **THEN** the drawing produces real browser audio before pointer release
- **AND** completed geometry remains editable after release
