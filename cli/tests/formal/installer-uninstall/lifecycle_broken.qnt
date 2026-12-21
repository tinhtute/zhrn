// Quint, broken variant: uninstall resolves an edited file too, so it drops the saved
// original while the file holds the consumer's later edit. `inv` (preserved) must fail.
// @base lifecycle.qnt
// @mutate ["else (d, false)\n", "else (d, true)\n"]
