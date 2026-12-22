(* Step 2 of verifying SprinklerTz: what a successful call does with the money.

   Nothing here retypes the contract. `code` below is the typed program that Mi-Cho-Coq's own parser
   and type checker produce from the exact text of contracts/sprinkler_tz.tz (via SprinklerSource.v),
   so every statement is about the deployed file.

   Round 1 (this file so far):
   - extract the typed contract and print it in the CI log, so later rounds can be written against
     its real shape;
   - prove a general fact about Michelson's ITER over a list: if each pass of the loop body takes
     one step of a relation R, the whole loop is a chain of R steps, one per list element. *)

From Stdlib Require Import String.
From Stdlib Require Import List ZArith Lia.
From Michocoq Require Import base syntax semantics.
From Michocoq Require error main.
Import error.
From Sprinkler Require Import SprinklerSource.

(* ---------- The deployed contract, as Mi-Cho-Coq types it ---------- *)

Definition file_M := main.contract_file_M source main.fixed_fuel.

Fact file_ok : error.success file_M.
Proof. vm_compute. exact I. Defined.

Definition the_file : syntax.contract_file := Eval vm_compute in error.extract file_M file_ok.

Definition the_script := Eval vm_compute in projT2 the_file.

Definition param_tree : entrypoints.entrypoint_tree :=
  Eval vm_compute in (match the_script with Mk_script p _ _ _ _ _ _ _ => p end).

Definition code :=
  ltac:(let s := eval cbv delta [the_script] in the_script in
        match s with Mk_script _ _ _ _ _ _ ?c _ => exact c end).

(* Printed in the CI log. *)
Print param_tree.
Check code.
Print code.

(* ---------- ITER over a list, in general ---------- *)

Section Iter.

Context {ctxt : proto_context}.

(* star R l st st' : starting from st, one R step per element of l, in order, ends in st'. *)
Inductive star {A S : Type} (R : A -> S -> S -> Prop) : Datatypes.list A -> S -> S -> Prop :=
| star_nil st : star R nil st st
| star_cons x l st st1 st2 : R x st st1 -> star R l st1 st2 -> star R (cons x l) st st2.

Lemma iter_list_sound {sty} (env : @proto_env ctxt sty) (a : type) (S : stack_type)
      (body : instruction_seq sty Datatypes.false (a ::: S) S)
      (k : Datatypes.nat)
      (R : @semantics.data ctxt a -> stack S -> stack S -> Prop)
      (Hbody : forall x st psi n, k <= n ->
         eval_seq_precond n env body psi (x, st) ->
         exists st', R x st st' /\ psi (st', env)) :
  forall (l : Datatypes.list (@semantics.data ctxt a)) st psi n,
    List.length l + k + 1 <= n ->
    eval_precond n env (ITER (i := iter_list a) body) psi (l, st) ->
    exists st', star R l st st' /\ psi (st', env).
Proof.
  intro l.
  induction l as [|x l IH]; intros st psi n Hn H.
  - destruct n as [|n]; [simpl in Hn; lia|].
    exists st. split; [constructor|exact H].
  - destruct n as [|n]; [simpl in Hn; lia|].
    change (eval_seq_precond n env body
              (fun '(SB, env0) => eval_precond n env0 (ITER (i := iter_list a) body) psi (l, SB))
              (x, st)) in H.
    assert (Hk : k <= n) by (simpl in Hn; lia).
    destruct (Hbody x st _ n Hk H) as (st1 & HR & Hpsi).
    assert (Hn' : List.length l + k + 1 <= n) by (simpl in Hn; lia).
    destruct (IH st1 psi n Hn' Hpsi) as (st2 & Hs & Hp).
    exists st2. split; [econstructor; eassumption|exact Hp].
Qed.

End Iter.
