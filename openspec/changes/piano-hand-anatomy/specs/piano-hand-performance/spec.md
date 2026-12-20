## ADDED Requirements

### Requirement: Reachable and continuous playing hand model

The 3D piano SHALL depict articulated left and right playing hands with individual digits and a coherent palm-to-wrist silhouette. A representative note within a displayed hand's reachable range SHALL retain pad contact with the moving key. The illustrative pose SHALL NOT expand without bound to cover simultaneous notes.

#### Scenario: Reproduce the wide chord

- **WHEN** a player holds G4 and adds F5 in the default 36-key view
- **THEN** the hands SHALL use a reachable span rather than stretching adjacent fingers across the chord
- **AND** both played notes SHALL remain audible and their keys illuminated

#### Scenario: Close hands and ordinary chord changes

- **WHEN** a player holds G3 and C4 or adds and removes neighboring notes from an ordinary chord
- **THEN** the idle inward thumbs SHALL leave each other space and normal held contacts SHALL remain stable
- **AND** switching between overview and hand close-up SHALL NOT change the playable keyboard
