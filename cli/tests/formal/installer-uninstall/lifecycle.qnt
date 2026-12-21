// Quint, pass variant: a hand model of the per-file ownership rules of
// cli/src/installer/install.ts and cli/src/installer/uninstall.ts for one managed doc
// (.monows/WORKFLOW.md). Coverage: hand model, randomized simulation (not the real code).
// disk: 0 absent, 1 zhrn's bytes (the recorded base), 2 and 3 consumer bytes.
// orig: the saved pre-install original (0 none). origin: 0 unknown, 1 created, 2 preexisting.
// owed: the consumer bytes the file held before the first install (0 none), until restored.
// Install: origin is decided once (ledger.record), a preexisting file is copied to the
// original once, then zhrn's bytes are written. Uninstall: at the base, restore the original
// (preexisting) or remove (created); edited bytes are kept, and so is the original.
// @quint --max-samples=3000 --max-steps=10
module lifecycle {
  var disk: int
  var orig: int
  var origin: int
  var installed: bool
  var owed: int
  var roundTrip: bool

  action init = all {
    nondet d = Set(0, 2).oneOf()
    disk' = d,
    orig' = 0,
    origin' = 0,
    installed' = false,
    owed' = 0,
    roundTrip' = true,
  }

  action install = {
    val o = if (origin == 0) (if (disk == 0) 1 else 2) else origin
    all {
      origin' = o,
      orig' = if (o == 2 and orig == 0 and disk != 0) disk else orig,
      disk' = 1,
      installed' = true,
      owed' = if (installed) owed else disk,
      roundTrip' = roundTrip,
    }
  }

  // (next disk, resolved): the decision table of uninstall.ts for WORKFLOW.md and PROJECT.md
  def decide(d: int, o: int, src: int): (int, bool) =
    if (d == 0) (0, o == 0)
    else if (d == 1) (if (src == 2 and o != 0) (o, true) else if (src == 1 and o == 0) (0, true) else (d, false))
    else if (o != 0 and d == o) (d, true)
    else (d, false)

  action uninstall = all {
    installed,
    val r = decide(disk, orig, origin)
    all {
      disk' = r._1,
      orig' = if (r._2) 0 else orig,
      origin' = if (r._2) 0 else origin,
      installed' = not(r._2),
      owed' = if (r._1 == owed) 0 else owed,
      roundTrip' = (roundTrip and (disk != 1 or (r._2 and r._1 == owed))),
    },
  }

  action edit = {
    nondet v = Set(0, 2, 3).oneOf()
    all { disk' = v, orig' = orig, origin' = origin, installed' = installed, owed' = owed, roundTrip' = roundTrip }
  }

  action step = any { install, uninstall, edit }

  // The bytes the consumer had before install are always on disk or in the saved original.
  val preserved = owed == 0 or disk == owed or orig == owed
  // Uninstall of an untouched install (disk at the base) resolves the file to its pre-install bytes.
  val inv = preserved and roundTrip
}
