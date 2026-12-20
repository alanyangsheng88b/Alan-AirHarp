## ADDED Requirements

### Requirement: Real workspace-first presentation

The experience SHALL prioritize the current instrument or editor and its contextual controls over unrelated controls while retaining existing working tools and links.

#### Scenario: Switching among five instruments

- **WHEN** a user opens a five-studio destination
- **THEN** the corresponding real stage, or editor, remains usable without creating a separate project or starting the camera automatically

### Requirement: Search existing workspace tools

The workbench SHALL search discoverable workspace functions and open the existing matching destination.

#### Scenario: Find the piano without a mouse or camera

- **WHEN** someone opens the tool search and searches for 钢琴 跟弹
- **THEN** the piano result opens the working piano without a capture permission request

#### Scenario: Dismiss search

- **WHEN** someone closes the command dialog without navigating
- **THEN** focus returns to the original entry control
