# Academy: theory and practice release

- Repository and Pages base: apotet/netops-academy, /netops-academy/.
- Build from current production source, with editorial catalogue and NET-05 pinned
  to mirror commit 2ba0d4a482d3d9265e2edf743ad1d15946abc745 and Studio pinned to
  3149d2db113492ad06e019261f366d30b17ca89f. Both build inputs require exact checksums.
- Include the Overview, Competency Map, Textbook, Practice and Progress surfaces,
  integrated Studio labs, and NET-05 §§ 5.1–5.5.
- Exclude the standalone VM 01, Ansible 01, SNMP 01 and NetFlow 01 practicums.
  The separate apotet/netops exams and question-bank archive is not a dependency.
- Keep the lesson return in the current site's base pathname, including on mobile.
  Self-assessment reports a successful write only after reading back the exact value.
- Use the existing PR checks and the main-only Pages deployment workflow.
  Revert the exact release commit via a reviewed PR for rollback, never force-push.
