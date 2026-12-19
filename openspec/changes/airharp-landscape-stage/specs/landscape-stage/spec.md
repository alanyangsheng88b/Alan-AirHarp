## ADDED Requirements

### Requirement: Direct access to the landscape work surface

On short landscape viewports the rhythm and visual workbench SHALL expose their real work surface without requiring an initial scroll and SHALL keep their transport accessible.

#### Scenario: Enter the workspaces on a short landscape phone

- **WHEN** the rhythm or visual workspace opens at 568 by 320 CSS pixels
- **THEN** at least 116 CSS pixels of the actual work surface can be reached in the first viewport, including hit testing above the rhythm transport
- **AND** audio preview or playback can start and stop without camera permission

#### Scenario: Continue working in portrait

- **WHEN** that route opens in portrait
- **THEN** the existing mobile navigation and work surface remain available without horizontal page overflow
