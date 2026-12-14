## ADDED Requirements

### Requirement: Independent piano playback readiness

The workbench SHALL allow piano keyboard and touch attacks to reach the existing audio graph without waiting for the light-string worklet, while preserving normal worklet loading.

#### Scenario: Worklet request is delayed while playing a cold piano

- **WHEN** the first C4 is pressed with the physical-string worklet request held
- **THEN** the held key produces measurable PCM at the piano track and at the master output before the request is released

### Requirement: Visible mobile piano surface

The workbench SHALL keep the piano keys reachable and playable while the gesture strip displays status or opens settings.

#### Scenario: Portrait and landscape piano

- **WHEN** a mobile-sized viewport opens the piano with its input strip
- **THEN** the keys fit the tested viewport and the established gesture and touch controls remain functional

### Requirement: Preserve public routes and private release isolation

The workbench SHALL retain legacy mode URLs and project import behavior and SHALL keep this preview separate from previous releases.

#### Scenario: Opening a legacy mode link

- **WHEN** a historical mode URL is opened
- **THEN** the corresponding working tool is selected without replacing local projects or requesting the camera implicitly
