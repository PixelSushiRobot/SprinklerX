(* Step 2 of verifying SprinklerTz: what a successful call does with the money.

   Nothing here retypes the contract. `code` below is the typed program that Mi-Cho-Coq's own parser
   and type checker produce from the exact text of contracts/sprinkler_tz.tz (via SprinklerSource.v),
   so every statement is about the deployed file.

   Main result, `conservation` (end of file): if a call with list `l` succeeds, then
   - the operations it returns are, in list order, exactly one transfer per entry of `l`,
     each carrying that entry's amount; and
   - the amounts in `l` add up to exactly AMOUNT (the tez sent with the call),
   so everything sent is passed on and the contract keeps nothing.

   "Succeeds" is Mi-Cho-Coq's weakest precondition `eval_seq_precond fuel env code psi input`: the run
   ends without failing and its result satisfies `psi`. The theorem holds for every `psi`, every
   amount of fuel and every environment `env` (so every value of AMOUNT and every answer CONTRACT
   gives). *)

From Stdlib Require Import String.
From Stdlib Require Import List ZArith Lia.
From Michocoq Require Import base syntax semantics.
From Michocoq Require error main tez comparable.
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

(* The contract's self type, the loop body, the type of one list entry, and the stack the loop
   carries (running total, operations so far). All read off the typed contract. *)
Definition sty := ltac:(match type of code with instruction_seq ?s _ _ _ => exact s end).

Definition body :=
  ltac:(let c := eval cbv delta [code] in code in
        match c with context [ITER ?b] => exact b end).

(* The code after the loop: compare the total with AMOUNT, then return the operations. *)
Definition suffix :=
  ltac:(let c := eval cbv delta [code] in code in
        match c with context [SEQ (ITER _) ?s] => exact s end).

Definition elt_ty : type :=
  Eval cbv in ltac:(match type of body with instruction_seq _ _ (Datatypes.cons ?e _) _ => exact e end).

Definition S0 : stack_type :=
  Eval cbv in ltac:(match type of body with instruction_seq _ _ _ ?s => exact s end).

(* Printed in the CI log. *)
Set Printing Depth 100000.
Print param_tree.
Print elt_ty.
Print S0.
Print body.
Print suffix.

(* Keep these folded while unfolding the contract, so the proof can name them. *)
Arguments tez.of_Z : simpl never.
Arguments tez.to_Z : simpl never.
Arguments tez.compare : simpl never.
Arguments comparable.comparison_to_int : simpl never.
Arguments error.precond : simpl never.

Section Proofs.

Context {ctxt : proto_context}.

(* ---------- ITER over a list, in general ---------- *)

(* star R l st st' : starting from st, one R step per element of l, in order, ends in st'. *)
Inductive star {A S : Type} (R : A -> S -> S -> Prop) : Datatypes.list A -> S -> S -> Prop :=
| star_nil st : star R nil st st
| star_cons x l st st1 st2 : R x st st1 -> star R l st1 st2 -> star R (cons x l) st st2.

(* A precondition with no fuel left is false. *)
Ltac nofuel H :=
  cbn in H; first [ contradiction | discriminate | exact (False_ind _ H) | (exfalso; exact H) ].

(* If each pass of the body takes one R step (and fails or succeeds; nothing else), then the whole
   loop takes one R step per element, in order. *)
Lemma iter_list_sound {sty'} (env : @proto_env ctxt sty') (a : type) (S : stack_type)
      (bd : instruction_seq sty' Datatypes.false (a ::: S) S)
      (R : @semantics.data ctxt a -> stack S -> stack S -> Prop)
      (Hbody : forall x st psi n,
         eval_seq_precond n env bd psi (x, st) ->
         exists st', R x st st' /\ psi (st', env)) :
  forall (l : Datatypes.list (@semantics.data ctxt a)) st psi n,
    eval_precond n env (ITER (i := iter_list a) bd) psi (l, st) ->
    exists st', star R l st st' /\ psi (st', env).
Proof.
  intro l.
  induction l as [|x l IH]; intros st psi n H.
  - destruct n as [|n]; [nofuel H|].
    exists st. split; [constructor|exact H].
  - destruct n as [|n]; [nofuel H|].
    change (eval_seq_precond n env bd
              (fun '(SB, env0) => eval_precond n env0 (ITER (i := iter_list a) bd) psi (l, SB))
              (x, st)) in H.
    destruct (Hbody x st _ n H) as (st1 & HR & Hpsi).
    destruct (IH st1 psi n Hpsi) as (st2 & Hs & Hp).
    exists st2. split; [econstructor; eassumption|exact Hp].
Qed.

(* ---------- Running the contract's code symbolically ---------- *)

(* H is "eval_precond fuel env (ITER body) psi stack": the last three arguments are the instruction,
   the postcondition and the stack, whatever the number of implicit arguments before them. *)
Ltac at_iter H :=
  lazymatch type of H with ?f ?i ?psi ?st =>
    lazymatch i with @ITER _ _ _ _ _ _ => idtac end end.

(* Michelson's interpreter in Mi-Cho-Coq counts down a fuel number. When unfolding is stuck on a fuel
   variable, split it: no fuel left (the precondition is false) or one more step. *)
Ltac use_fuel H :=
  match goal with n : Datatypes.nat |- _ =>
    lazymatch type of H with ?f ?i ?psi ?st =>
      lazymatch f with context [n] =>
        let m := fresh "m" in destruct n as [|m] end end end.

(* H says the run fails here (FAILWITH, or out of fuel): nothing to prove on this path. *)
Ltac dead H :=
  first [ discriminate H | (hnf in H; discriminate H)
        | lazymatch type of H with Logic.False => destruct H end
        | (cbn in H; lazymatch type of H with Logic.False => destruct H end) ].

(* Unfold the precondition H one instruction at a time, keeping every fact it yields (each IF that
   did not fail, each CONTRACT that found a contract, each ADD that did not overflow). Stops at ITER. *)
Ltac run H :=
  repeat (tryif at_iter H then fail else
    first
      [ dead H
      | lazymatch type of H with _ /\ _ => let Hc := fresh "Hc" in destruct H as [Hc H] end
      | lazymatch type of H with @ex _ _ => let y := fresh "y" in destruct H as [y H] end
      | lazymatch type of H with error.precond _ _ =>
          let z := fresh "z" in let Hz := fresh "Hz" in
          apply error.precond_exists in H; destruct H as [z [Hz H]] end
      | progress cbn in H
      | use_fuel H ]).

(* On failure, print every hypothesis and the goal to the CI log, then fail. *)
Ltac dump :=
  try (match goal with h : ?T |- _ => idtac "HYP" h ":" T; fail end);
  match goal with |- ?G => idtac "GOAL:" G end.

Ltac or_dump t := first [ t | (dump; fail 1) ].

(* ---------- One pass of the loop body ---------- *)

(* o is a transfer of exactly m. (Logic.False: plain `False` is Michelson's boolean constant here.) *)
Definition transfer_of (m : tez.mutez) (o : @op ctxt) : Prop :=
  match o with Transfer _ _ _ _ a => a = m | _ => Logic.False end.

(* One pass over entry x: the running total grows by x's amount, and exactly one operation, a
   transfer of x's amount, is put on the front of the operation list. *)
Definition step (x : @semantics.data ctxt elt_ty) (st st' : @stack ctxt S0) : Prop :=
  let '(acc, (ops, _)) := st in
  let '(acc', (ops', _)) := st' in
  tez.to_Z acc' = (tez.to_Z acc + tez.to_Z (snd x))%Z /\
  exists o, ops' = Datatypes.cons o ops /\ transfer_of (snd x) o.

Lemma body_step (env : @proto_env ctxt sty) :
  forall (x : @semantics.data ctxt elt_ty) (st : @stack ctxt S0) psi n,
    eval_seq_precond n env body psi (x, st) ->
    exists st', step x st st' /\ psi (st', env).
Proof.
  intros x st psi n H.
  destruct x as [d m]. destruct st as [acc [ops []]].
  unfold body in H.
  (* Both branches (Tezos entry, EVM entry) leave the same two goals: the new total, and the new
     operation. Each finishing tactic picks its goal by shape, so the number of goals does not matter. *)
  destruct d as [a | s]; run H;
    or_dump ltac:(refine (ex_intro _ _ (conj _ H)); cbn; split);
    or_dump ltac:(first
      [ (* the total: ADD did not overflow, so the new total is the old one plus the amount *)
        match goal with Hz : _ = error.Return _ |- tez.to_Z _ = _ =>
          try unfold add_tez in Hz; apply tez.of_Z_to_Z_eqv in Hz; rewrite Hz; lia end
      | (* the operation: one transfer of the entry's amount, put in front of the others *)
        (eexists; split;
         [ reflexivity
         | first [ exact eq_refl | (cbn; reflexivity)
                 | (unfold transfer_of, transfer_tokens; cbn; reflexivity) ] ]) ]).
Qed.

(* ---------- The whole loop ---------- *)

Definition sum_amounts (l : Datatypes.list (@semantics.data ctxt elt_ty)) : Z :=
  List.fold_right (fun e s => (tez.to_Z (snd e) + s)%Z) 0%Z l.

Lemma sum_nil : sum_amounts Datatypes.nil = 0%Z.
Proof. reflexivity. Qed.

Lemma sum_cons x l : sum_amounts (Datatypes.cons x l) = (tez.to_Z (snd x) + sum_amounts l)%Z.
Proof. reflexivity. Qed.

(* Plain arithmetic, stated over Z so that `apply` can match the contract's terms up to computation
   (`lia` needs them to be written identically, and after unfolding they are not always). *)
Lemma zadd (a a1 a2 s r : Z) : a1 = (a + s)%Z -> a2 = (a1 + r)%Z -> a2 = (a + (s + r))%Z.
Proof. intros; subst; lia. Qed.

Lemma zfin (s a z m : Z) : a = (z + s)%Z -> z = 0%Z -> m = a -> s = m.
Proof. intros; subst; lia. Qed.

(* After the loop: the total grew by the sum of all amounts, and the new operations, read in list
   order, are one transfer per entry with that entry's amount. *)
Lemma star_inv l (st st' : @stack ctxt S0) :
  star step l st st' ->
  tez.to_Z (fst st') = (tez.to_Z (fst st) + sum_amounts l)%Z /\
  exists nw, fst (snd st') = nw ++ fst (snd st) /\
             List.Forall2 (fun e o => transfer_of (snd e) o) l (List.rev nw).
Proof.
  induction 1 as [st | x l st st1 st2 HR _ IH].
  - split.
    + rewrite sum_nil. lia.
    + exists Datatypes.nil. split; [reflexivity | constructor].
  - destruct st as [a [o u]], st1 as [a1 [o1 u1]], st2 as [a2 [o2 u2]].
    unfold step in HR; simpl in HR. destruct HR as [H1 [op1 [H2 H3]]].
    cbn [fst snd] in IH |- *. destruct IH as [H4 [nw [H5 H6]]].
    split.
    + rewrite sum_cons.
      or_dump ltac:(eapply zadd; [exact H1 | exact H4]).
    + exists (nw ++ Datatypes.cons op1 Datatypes.nil). split.
      * rewrite H5, H2, <- List.app_assoc. reflexivity.
      * rewrite List.rev_app_distr. cbn [List.rev List.app]. constructor; assumption.
Qed.

Lemma eq_of_cmp (a b : tez.mutez) :
  (comparable.comparison_to_int (tez.compare a b) =? 0)%Z = true -> a = b.
Proof.
  intro H. apply Z.eqb_eq in H. apply comparable.comparison_to_int_Eq in H.
  apply tez.compare_eq_iff in H. exact H.
Qed.

(* ---------- The theorem ---------- *)

Theorem conservation (env : @proto_env ctxt sty)
        (l : Datatypes.list (@semantics.data ctxt elt_ty)) (fuel : Datatypes.nat) psi :
  eval_seq_precond fuel env code psi ((l, tt), tt) ->
  exists ops : Datatypes.list (@op ctxt),
    psi (((ops, tt), tt), env) /\
    List.Forall2 (fun e o => transfer_of (snd e) o) l (List.rev ops) /\
    sum_amounts l = tez.to_Z (amount env).
Proof.
  intro H. unfold code in H. run H.
  (* Every instruction before the loop runs with the same fuel, so unfolding them also unfolds the
     loop's first pass (proof run 16). Fold it back: H is exactly "the loop, started on the full list
     with a total of 0 and no operations, then the rest of the code". `exact` checks this by
     computation, so nothing is assumed. *)
  match goal with n : Datatypes.nat |- _ =>
    assert (HI : eval_precond (S n) env (ITER (i := iter_list elt_ty) body)
                   (fun '(SB, env0) => eval_seq_precond (S n) env0 suffix psi SB)
                   (l, (tez.zero, (Datatypes.nil, tt))));
    [ or_dump ltac:(first [ exact H | (cbn; exact H) ]) | ] end.
  or_dump ltac:(destruct (iter_list_sound env elt_ty S0 body step (body_step env) l _ _ _ HI)
                  as [stf [Hstar Hk]]).
  destruct stf as [acc [ops []]].
  run Hk.
  or_dump ltac:(match goal with Hc : (_ =? _)%Z = true |- _ =>
                  apply eq_of_cmp in Hc; rename Hc into Hamt end).
  destruct (star_inv _ _ _ Hstar) as [Hsum [nw [Hops Hf]]].
  cbn [fst snd] in Hsum, Hops.
  exists ops. split; [exact Hk|]. split.
  - rewrite Hops, List.app_nil_r. exact Hf.
  - (* The loop started from a total of 0 and ended at the total that was compared with AMOUNT. *)
    or_dump ltac:(
      match type of Hsum with _ = (tez.to_Z ?z + _)%Z =>
        eapply (zfin _ _ (tez.to_Z z) _ Hsum);
        [ vm_compute; reflexivity
        | first [ rewrite Hamt; reflexivity | rewrite <- Hamt; reflexivity | congruence ] ] end).
Qed.

End Proofs.

(* Printed in the CI log: the statement, and every assumption it rests on. *)
Check @conservation.
Print Assumptions conservation.
