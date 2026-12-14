## ADDED Requirements
### Requirement: Piano-first access without camera
The preview SHALL open directly in the piano workstation while keeping the ordinary harp startup and all existing tools.

#### Scenario: Start playing without a camera
- **WHEN** a user opens the piano entry and presses a note
- **THEN** the instrument can unlock audio without a camera prompt and has a route back to the other studio modes

### Requirement: Consistent visible notes and shared transport
The keyboard SHALL play distinct visible notes in the selected range, allow multiple pointers, and release voices on cancellation or departure without creating stuck notes.

#### Scenario: Play the central octave
- **WHEN** the user selects C4–B4 and presses the computer A and W keys
- **THEN** the screen and audio model receive C4 and C♯4, not notes outside the selected range

#### Scenario: Preserve a short deliberate tap
- **WHEN** a user releases a note before the scheduled attack
- **THEN** the note has a short audible gate unless the gesture is cancelled

### Requirement: MIDI source is explicit
A completed recording MAY export automatically until the user explicitly opens a different score; later exports SHALL reflect the opened score and preserve the earlier take for reloading.

#### Scenario: Import a different score after recording
- **WHEN** a take exists and the user imports another MIDI file
- **THEN** export contains the imported notes without requiring the take to be erased
