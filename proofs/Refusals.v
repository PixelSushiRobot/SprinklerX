(* Step 3 of verifying SprinklerTz: the calls it refuses.

   Main result, `success_requires`: if a call with list `l` succeeds, then `l` is not empty, has at
   most 100 entries, and every amount in it is non-zero. The three refusals follow from it:
   - `refuses_empty`:    a call with an empty list fails;
   - `refuses_too_many`: a call with more than 100 entries fails;
   - `refuses_zero`:     a call with any entry of 0 mutez fails.

   "Fails" means: for every postcondition `psi` (including "anything at all"), the weakest
   precondition `eval_seq_precond fuel env code psi input` is false, so no run of the contract ends
   without failing. As in Conservation.v, this holds for every amount of fuel and every environment,
   and `code` is the typed program Mi-Cho-Coq builds from the exact text of contracts/sprinkler_tz.tz. *)

From Stdlib Require Import String.
From Stdlib Require Import List ZArith NArith Lia.
From Michocoq Require Import base syntax semantics.
From Michocoq Require error main tez comparable.
Import error.
From Sprinkler Require Import SprinklerSource Conservation.

Arguments tez.of_Z : simpl never.
Arguments tez.to_Z : simpl never.
Arguments tez.compare : simpl never.
Arguments comparable.comparison_to_int : simpl never.
Arguments error.precond : simpl never.

(* The tactics that step through the contract, as in Conservation.v (r_ = this file's copy). *)
Ltac r_nofuel H :=
  cbn in H; first [ contradiction | discriminate | exact (False_ind _ H) | (exfalso; exact H) ].

Ltac r_at_iter H :=
  lazymatch type of H with ?f ?i ?psi ?st =>
    lazymatch i with @ITER _ _ _ _ _ _ => idtac end end.

Ltac r_use_fuel H :=
  match goal with n : Datatypes.nat |- _ =>
    lazymatch type of H with ?f ?i ?psi ?st =>
      lazymatch f with context [n] =>
        let m := fresh "m" in destruct n as [|m] end end end.

Ltac r_dead H :=
  first [ discriminate H | (hnf in H; discriminate H)
        | lazymatch type of H with Logic.False => destruct H end
        | (cbn in H; lazymatch type of H with Logic.False => destruct H end) ].

Ltac r_run H :=
  repeat (tryif r_at_iter H then fail else
    first
      [ r_dead H
      | lazymatch type of H with _ /\ _ => let Hc := fresh "Hc" in destruct H as [Hc H] end
      | lazymatch type of H with @ex _ _ => let y := fresh "y" in destruct H as [y H] end
      | lazymatch type of H with error.precond _ _ =>
          let z := fresh "z" in let Hz := fresh "Hz" in
          apply error.precond_exists in H; destruct H as [z [Hz H]] end
      | progress cbn in H
      | r_use_fuel H ]).

Ltac r_dump :=
  try (match goal with h : ?T |- _ => idtac "HYP" h ":" T; fail end);
  match goal with |- ?G => idtac "GOAL:" G end.

Ltac r_or_dump t := first [ t | (r_dump; fail 1) ].

(* ---------- What each check in the contract tells us when it does not fail ---------- *)

(* `SIZE; PUSH nat 0; COMPARE; EQ; IF { FAILWITH } {}` passed: the size is not 0. *)
Lemma ne0 (n : N) : (comparable.comparison_to_int (N.compare 0%N n) =? 0)%Z = false -> n <> 0%N.
Proof. intros H E. subst n. vm_compute in H. discriminate H. Qed.

Lemma ne0' (n : N) : (comparable.comparison_to_int (N.compare n 0%N) =? 0)%Z = false -> n <> 0%N.
Proof. intros H E. subst n. vm_compute in H. discriminate H. Qed.

(* `PUSH nat 100; SWAP; COMPARE; GT; IF { FAILWITH } {}` passed: the size is at most 100. *)
Lemma le100 (n : N) : (comparable.comparison_to_int (N.compare n 100%N) >? 0)%Z = false -> (n <= 100)%N.
Proof.
  revert n. intros n H. revert H.
  destruct (N.compare_spec n 100%N) as [E|E|E]; intro H;
    [ lia | lia | vm_compute in H; discriminate H ].
Qed.

(* The same bound, from N (what SIZE returns) to the length of the list. *)
Lemma of_nat_le100 (k : Datatypes.nat) : (N.of_nat k <= 100)%N -> (k <= 100)%nat.
Proof.
  intro H.
  first
    [ lia
    | (apply N2Z.inj_le in H; rewrite nat_N_Z in H; change (Z.of_N 100%N) with 100%Z in H; lia) ].
Qed.

(* `PUSH mutez 0; COMPARE; EQ; IF { FAILWITH } {}` passed: the two amounts differ. *)
Lemma nz (a b : tez.mutez) :
  (comparable.comparison_to_int (tez.compare a b) =? 0)%Z = false -> a <> b.
Proof.
  intros H E. subst b.
  rewrite (proj2 (tez.compare_eq_iff a a) eq_refl) in H.
  vm_compute in H. discriminate H.
Qed.

Lemma nz3 (z m : tez.mutez) : z <> m -> tez.to_Z z = 0%Z -> tez.to_Z m <> 0%Z.
Proof. intros Hne Hz Hm. apply Hne. apply tez.to_Z_inj. rewrite Hz, Hm. reflexivity. Qed.

Section Proofs.

Context {ctxt : proto_context}.

(* ---------- One pass of the loop: the entry's amount is not 0 ---------- *)

Definition nzstep (x : @semantics.data ctxt elt_ty) (st st' : @stack ctxt S0) : Prop :=
  tez.to_Z (snd x) <> 0%Z.

Lemma body_nonzero (env : @proto_env ctxt sty) :
  forall (x : @semantics.data ctxt elt_ty) (st : @stack ctxt S0) psi n,
    eval_seq_precond n env body psi (x, st) ->
    exists st', nzstep x st st' /\ psi (st', env).
Proof.
  intros x st psi n H.
  destruct x as [d m]. destruct st as [acc [ops []]].
  unfold body in H.
  destruct d as [a | s]; r_run H;
    r_or_dump ltac:(refine (ex_intro _ _ (conj _ H)); unfold nzstep; cbn);
    r_or_dump ltac:(match goal with Hc : (_ =? _)%Z = false |- _ =>
      solve [ eapply nz3; [ eapply nz; exact Hc | vm_compute; reflexivity ] ] end).
Qed.

Lemma star_nonzero l (st st' : @stack ctxt S0) :
  star nzstep l st st' -> List.Forall (fun e => tez.to_Z (snd e) <> 0%Z) l.
Proof. induction 1 as [st | x l st st1 st2 HR _ IH]; constructor; assumption. Qed.

(* ---------- The theorem ---------- *)

Theorem success_requires (env : @proto_env ctxt sty)
        (l : Datatypes.list (@semantics.data ctxt elt_ty)) (fuel : Datatypes.nat) psi :
  eval_seq_precond fuel env code psi ((l, tt), tt) ->
  l <> Datatypes.nil /\ (List.length l <= 100)%nat /\
  List.Forall (fun e => tez.to_Z (snd e) <> 0%Z) l.
Proof.
  intro H. unfold code in H. r_run H.
  (* The two checks before the loop passed. *)
  r_or_dump ltac:(match goal with Hc : (_ =? _)%Z = false |- _ =>
    first [ pose proof (ne0 _ Hc) as Hne | pose proof (ne0' _ Hc) as Hne ] end).
  r_or_dump ltac:(match goal with Hc : (_ >? _)%Z = false |- _ =>
    pose proof (le100 _ Hc) as Hle end).
  r_or_dump ltac:(change (N.of_nat (List.length l) <> 0%N) in Hne).
  r_or_dump ltac:(change (N.of_nat (List.length l) <= 100)%N in Hle).
  (* The loop: fold it back as in Conservation.v, then every pass shows its amount is not 0. *)
  match goal with n : Datatypes.nat |- _ =>
    assert (HI : eval_precond (S n) env (ITER (i := iter_list elt_ty) body)
                   (fun '(SB, env0) => eval_seq_precond (S n) env0 suffix psi SB)
                   (l, (tez.zero, (Datatypes.nil, tt))));
    [ r_or_dump ltac:(first [ exact H | (cbn; exact H) ]) | ] end.
  r_or_dump ltac:(destruct (iter_list_sound env elt_ty S0 body nzstep (body_nonzero env) l _ _ _ HI)
                    as [stf [Hstar _]]).
  split; [|split].
  - intro E. subst l. apply Hne. reflexivity.
  - r_or_dump ltac:(exact (of_nat_le100 _ Hle)).
  - exact (star_nonzero _ _ _ Hstar).
Qed.

(* ---------- The three refusals ---------- *)

Corollary refuses_empty (env : @proto_env ctxt sty) (fuel : Datatypes.nat) psi :
  ~ eval_seq_precond fuel env code psi ((Datatypes.nil, tt), tt).
Proof.
  intro H. destruct (success_requires env Datatypes.nil fuel psi H) as [E _]. apply E. reflexivity.
Qed.

Corollary refuses_too_many (env : @proto_env ctxt sty)
          (l : Datatypes.list (@semantics.data ctxt elt_ty)) (fuel : Datatypes.nat) psi :
  (100 < List.length l)%nat -> ~ eval_seq_precond fuel env code psi ((l, tt), tt).
Proof.
  intros Hl H. destruct (success_requires env l fuel psi H) as [_ [E _]]. lia.
Qed.

Corollary refuses_zero (env : @proto_env ctxt sty)
          (l : Datatypes.list (@semantics.data ctxt elt_ty)) (fuel : Datatypes.nat) psi :
  (exists e, List.In e l /\ tez.to_Z (snd e) = 0%Z) ->
  ~ eval_seq_precond fuel env code psi ((l, tt), tt).
Proof.
  intros [e [Hin Hz]] H. destruct (success_requires env l fuel psi H) as [_ [_ F]].
  rewrite List.Forall_forall in F. exact (F e Hin Hz).
Qed.

End Proofs.

(* Printed in the CI log: the statements, and every assumption they rest on. *)
Check @success_requires.
Check @refuses_empty.
Check @refuses_too_many.
Check @refuses_zero.
Print Assumptions success_requires.
Print Assumptions refuses_zero.
