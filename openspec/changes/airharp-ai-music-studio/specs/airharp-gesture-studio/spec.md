## ADDED Requirements

### Requirement: Camera is opt-in and controllable
The piano workbench SHALL allow keyboard and touch with no camera request. Explicit camera startup SHALL display a pending state. Canceling or closing SHALL stop camera capture and prevent any later permission promise from restarting it.

#### Scenario: Permission resolves after cancellation
- **WHEN** a player cancels while permission is pending and media arrives later
- **THEN** the returned tracks are stopped before the application uses them
- **AND** the player can continue with keyboard or touch

### Requirement: Stable neutral calibration
The guided workflow SHALL allow aligning the playing area before collecting at least five distinct frames across at least 120 milliseconds. Movement, a missing hand or an interrupted sequence SHALL reset sampling. The workbench SHALL NOT play gesture notes while aligning or collecting.

#### Scenario: Finger moves while calibrating
- **WHEN** a finger moves beyond calibration tolerance before the required stable interval
- **THEN** the pending sample series resets without sounding a note
- **AND** a subsequent stable posture can complete calibration

### Requirement: Reversible editing of the current score
The workbench SHALL apply pitch transposition and onset quantization to the selected hand and interval. It SHALL preserve original imported files and raw recordings and provide undo. Playback, practice and MIDI export SHALL use the edited score.

#### Scenario: Export and undo a one-semitone edit
- **WHEN** the player applies a valid semitone edit and exports MIDI
- **THEN** the exported MIDI contains the adjusted pitches only in the selected range
- **AND** undo restores the prior pitches and timing
