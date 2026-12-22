(* Step 1 of verifying SprinklerTz: Mi-Cho-Coq reads the deployed contract.

   `source` is the exact text of contracts/sprinkler_tz.tz (proofs/gen.sh writes SprinklerSource.v).
   `contract_file_M` is Mi-Cho-Coq's own pipeline: lex, parse, expand macros, check primitive arities,
   then type-check against its formal Michelson type system. If any stage fails, the lemma below does
   not hold and the compiler stops.

   This proves nothing yet about what the contract does. It shows the proof in step 2 can be about the
   real file, and that Mi-Cho-Coq supports every instruction and literal the contract uses. *)

From Stdlib Require Import String.
From Michocoq Require error main.
From Sprinkler Require Import SprinklerSource.

(* Printed in the CI log: the result of each stage, so a failure says where it stopped. *)
Eval vm_compute in main.print_info source main.fixed_fuel.

Definition parsed := main.contract_file_M source main.fixed_fuel.

Lemma sprinkler_tz_typechecks :
  match parsed with error.Return _ => True | _ => False end.
Proof.
  vm_compute.
  exact I.
Qed.
