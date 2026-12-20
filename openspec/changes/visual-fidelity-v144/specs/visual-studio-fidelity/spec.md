## ADDED Requirements

### Requirement: Detailed real-time Visual Studio scenes

The visual workbench SHALL display refined real-time geometry for Crystal, Mechanical Core and Spectrum City without changing their selectable IDs or input model.

#### Scenario: Revisit an existing scene

- **WHEN** the user loads a supported historical preset or uses the existing scene selector
- **THEN** the scene associated with the existing ID SHALL still appear and react to the supported audio or demo source

### Requirement: Real quality levels with a bounded mobile budget

The visual workbench SHALL expose the actual framebuffer dimensions and SHALL render desktop high quality above nominal CSS resolution when fixed quality and the framebuffer budget allow it.

#### Scenario: Compare high and standard on desktop

- **WHEN** the user disables adaptive quality and selects high instead of standard in a supported desktop viewport
- **THEN** both dimensions SHALL increase up to the configured pixel budget
- **AND** the displayed size SHALL match the actual framebuffer

#### Scenario: Preserve mobile responsiveness and shared routes

- **WHEN** a mobile user selects high or switches between two scenes
- **THEN** the framebuffer SHALL respect the mobile scale limit
- **AND** the existing piano and sound workspace rendering policy SHALL remain unchanged
