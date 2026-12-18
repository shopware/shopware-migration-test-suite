# Migration test suite

End to end runs of SwagMigrationAssistant from a disposable source shop into a Shopware 6 target, and the checks that decide whether a run passed.

## Language

**Source system**:
The shop type data is migrated from, for example Shopware 5, at one version.
_Avoid_: Source shop, origin

**Target**:
The Shopware 6 shop the data is migrated into, at one version.
_Avoid_: Destination, Shopware 6 instance

**Fixture**:
The data set loaded into the source system before a run. It is stored as one dump per major version, and only the dump of the newest major version is edited.
_Avoid_: Seed, test data

**Major version**:
The first two numbers of a Shopware version, for example 5.4 or 6.7. Each major version has its own schema. A version like 5.7.14 is a release within the 5.7 major.
_Avoid_: Minor version

**Native schema**:
The tables and columns a source system version creates itself, as opposed to the schema the fixture was dumped from.
_Avoid_: Original schema, version schema

**Run**:
One migration of a fixture from a source system into a target, from boot to teardown.
_Avoid_: Job, test run

**Scenario**:
A named business situation in the fixture, for example a guest checkout, together with the values it must have in the target.
_Avoid_: Test case, expectation, snapshot

**Expected value**:
A field value of a migrated record that a scenario requires, worked out by hand from the source data.
_Avoid_: Golden value, snapshot value

**Business key**:
A field that identifies a record in both shops without generated ids, for example product number, customer email or order number.
_Avoid_: Id, natural key

**Entity count**:
The number of records of one entity a run adds to the target, compared with the number the fixture should produce.
_Avoid_: Total, record count

**Check**:
One rule that judges a run: the logs, the entity counts or the scenarios.
_Avoid_: Assertion, validation

**Verdict**:
Whether a run passed, decided from all checks together.
_Avoid_: Result, status

**Mismatch**:
One expected value of a scenario that differs from the target, named by its path.
_Avoid_: Diff, error

**Allowed log code**:
A migration log code that does not fail a run even at error or warning level.
_Avoid_: Ignored code, whitelist
