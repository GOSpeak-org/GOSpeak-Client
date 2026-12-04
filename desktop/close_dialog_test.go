package main

import (
	"testing"
)

// installCloseDialogState puts a pending question in place, as showCloseDialog
// would, without building a window: the window itself needs the native loop.
func installCloseDialogState(remember bool, answer func(CloseAction, bool)) *closeDialogState {
	state := &closeDialogState{remember: remember, answer: answer}
	closeDlg.mu.Lock()
	closeDlg.win = nil
	closeDlg.state = state
	closeDlg.mu.Unlock()
	return state
}

func clearCloseDialogState(t *testing.T) {
	t.Helper()
	closeDlg.mu.Lock()
	closeDlg.win = nil
	closeDlg.state = nil
	closeDlg.mu.Unlock()
}

func TestAnswerCloseDialogReportsTheChoiceOnce(t *testing.T) {
	t.Cleanup(func() { clearCloseDialogState(t) })

	var answers []CloseAction
	state := installCloseDialogState(true, func(action CloseAction, remember bool) {
		answers = append(answers, action)
	})

	answerCloseDialog(state, CloseActionQuit)
	// A second answer, e.g. a click that lands while the window is going away,
	// must not report again.
	answerCloseDialog(state, CloseActionTray)

	if len(answers) != 1 {
		t.Fatalf("reported %d answers, want 1: %v", len(answers), answers)
	}
	if answers[0] != CloseActionQuit {
		t.Fatalf("reported %q, want %q", answers[0], CloseActionQuit)
	}
}

func TestAnswerCloseDialogKeepsTheRememberedChoice(t *testing.T) {
	t.Cleanup(func() { clearCloseDialogState(t) })

	var gotRemember bool
	state := installCloseDialogState(true, func(_ CloseAction, remember bool) {
		gotRemember = remember
	})

	answerCloseDialog(state, CloseActionTray)

	if !gotRemember {
		t.Fatal("the checked \"don't ask again\" was dropped")
	}
}

func TestAnswerCloseDialogIgnoresAStaleQuestion(t *testing.T) {
	t.Cleanup(func() { clearCloseDialogState(t) })

	reported := false
	stale := &closeDialogState{answer: func(CloseAction, bool) { reported = true }}
	// The dialog was dismissed and a new question put in its place.
	installCloseDialogState(false, func(CloseAction, bool) { t.Fatal("answered the new question") })

	answerCloseDialog(stale, CloseActionQuit)

	if reported {
		t.Fatal("a stale dialog reported its answer")
	}
}

func TestAnsweringAClosedQuestionIsANoOp(t *testing.T) {
	// The question may already be gone: a quit closed every window, or the
	// user answered twice. Answering again must neither panic nor re-report.
	clearCloseDialogState(t)
	answerCloseDialog(&closeDialogState{answer: func(CloseAction, bool) {
		t.Fatal("answered a question that is no longer open")
	}}, CloseActionTray)
}
