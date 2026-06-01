package main

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"strings"
	"time"
)

const N = 9

type Board [N][N]int
type CandidateBoard [N][N]int

type SolveRequest struct {
	Board Board `json:"board"`
}

type SolveResponse struct {
	Success bool   `json:"success"`
	Board   Board  `json:"board"`
	Error   string `json:"error,omitempty"`
}

type RandomResponse struct {
	Success bool   `json:"success"`
	Level   string `json:"level"`
	Board   Board  `json:"board"`
	Error   string `json:"error,omitempty"`
}

type HealthResponse struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
}

func bit(v int) int { return 1 << v }

func countBits(x int) int {
	count := 0
	for x > 0 {
		count += x & 1
		x >>= 1
	}
	return count
}

func lowestBit(x int) int {
	for v := 1; v <= 9; v++ {
		if x&bit(v) != 0 {
			return v
		}
	}
	return 0
}

func isValidBoard(board *Board) bool {
	for r := 0; r < N; r++ {
		seen := [10]bool{}
		for c := 0; c < N; c++ {
			v := board[r][c]
			if v < 0 || v > 9 {
				return false
			}
			if v != 0 {
				if seen[v] {
					return false
				}
				seen[v] = true
			}
		}
	}

	for c := 0; c < N; c++ {
		seen := [10]bool{}
		for r := 0; r < N; r++ {
			v := board[r][c]
			if v != 0 {
				if seen[v] {
					return false
				}
				seen[v] = true
			}
		}
	}

	for br := 0; br < 3; br++ {
		for bc := 0; bc < 3; bc++ {
			seen := [10]bool{}
			for r := br * 3; r < br*3+3; r++ {
				for c := bc * 3; c < bc*3+3; c++ {
					v := board[r][c]
					if v != 0 {
						if seen[v] {
							return false
						}
						seen[v] = true
					}
				}
			}
		}
	}

	return true
}

func buildCandidates(board *Board) CandidateBoard {
	var cands CandidateBoard
	allMask := (1 << 10) - 2

	for r := 0; r < N; r++ {
		for c := 0; c < N; c++ {
			if board[r][c] == 0 {
				cands[r][c] = allMask
			}
		}
	}

	for r := 0; r < N; r++ {
		for c := 0; c < N; c++ {
			if v := board[r][c]; v != 0 {
				propagate(&cands, board, r, c, v)
			}
		}
	}

	return cands
}

func propagate(cands *CandidateBoard, board *Board, r, c, v int) {
	mask := ^bit(v)

	for col := 0; col < N; col++ {
		if board[r][col] == 0 {
			cands[r][col] &= mask
		}
	}

	for row := 0; row < N; row++ {
		if board[row][c] == 0 {
			cands[row][c] &= mask
		}
	}

	br, bc := (r/3)*3, (c/3)*3
	for dr := 0; dr < 3; dr++ {
		for dc := 0; dc < 3; dc++ {
			nr, nc := br+dr, bc+dc
			if board[nr][nc] == 0 {
				cands[nr][nc] &= mask
			}
		}
	}

	cands[r][c] = 0
}

func selectMRV(board *Board, cands *CandidateBoard) (int, int, bool) {
	bestR, bestC, bestCount := -1, -1, 10
	for r := 0; r < N; r++ {
		for c := 0; c < N; c++ {
			if board[r][c] == 0 {
				cnt := countBits(cands[r][c])
				if cnt < bestCount {
					bestCount = cnt
					bestR, bestC = r, c
				}
			}
		}
	}
	if bestR == -1 {
		return 0, 0, false
	}
	return bestR, bestC, true
}

func solve(board *Board, cands CandidateBoard) bool {
	r, c, found := selectMRV(board, &cands)
	if !found {
		return true
	}
	if cands[r][c] == 0 {
		return false
	}

	mask := cands[r][c]
	for mask != 0 {
		v := lowestBit(mask)
		mask &= ^bit(v)

		savedCands := cands
		board[r][c] = v
		propagate(&cands, board, r, c, v)

		if solve(board, cands) {
			return true
		}

		board[r][c] = 0
		cands = savedCands
	}

	return false
}

func isSafe(board *Board, r, c, v int) bool {
	for i := 0; i < N; i++ {
		if board[r][i] == v || board[i][c] == v {
			return false
		}
	}

	br, bc := (r/3)*3, (c/3)*3
	for dr := 0; dr < 3; dr++ {
		for dc := 0; dc < 3; dc++ {
			if board[br+dr][bc+dc] == v {
				return false
			}
		}
	}

	return true
}

func getPlainCandidates(board *Board, r, c int) []int {
	if board[r][c] != 0 {
		return nil
	}

	result := []int{}
	for v := 1; v <= 9; v++ {
		if isSafe(board, r, c, v) {
			result = append(result, v)
		}
	}

	return result
}

func selectMRVPlain(board *Board) (int, int, bool) {
	bestR, bestC, bestCount := -1, -1, 10
	for r := 0; r < N; r++ {
		for c := 0; c < N; c++ {
			if board[r][c] == 0 {
				cnt := len(getPlainCandidates(board, r, c))
				if cnt < bestCount {
					bestCount = cnt
					bestR, bestC = r, c
				}
			}
		}
	}
	if bestR == -1 {
		return 0, 0, false
	}
	return bestR, bestC, true
}

func fillBoardRandom(board *Board) bool {
	r, c, found := selectMRVPlain(board)
	if !found {
		return true
	}

	cands := getPlainCandidates(board, r, c)
	if len(cands) == 0 {
		return false
	}

	rand.Shuffle(len(cands), func(i, j int) {
		cands[i], cands[j] = cands[j], cands[i]
	})

	for _, v := range cands {
		board[r][c] = v
		if fillBoardRandom(board) {
			return true
		}
		board[r][c] = 0
	}

	return false
}

func countSolutions(board *Board, limit int) int {
	r, c, found := selectMRVPlain(board)
	if !found {
		return 1
	}

	cands := getPlainCandidates(board, r, c)
	if len(cands) == 0 {
		return 0
	}

	total := 0
	for _, v := range cands {
		board[r][c] = v
		total += countSolutions(board, limit)
		board[r][c] = 0
		if total >= limit {
			return total
		}
	}

	return total
}

func createSolvedBoard() Board {
	var board Board
	_ = fillBoardRandom(&board)
	return board
}

func getRemovalTarget(level string) int {
	switch strings.ToLower(level) {
	case "easy":
		return 38
	case "medium":
		return 46
	case "hard":
		return 52
	default:
		return 46
	}
}

func createRandomPuzzle(level string) Board {
	solved := createSolvedBoard()
	puzzle := solved
	targetRemove := getRemovalTarget(level)

	positions := make([]int, 81)
	for i := 0; i < 81; i++ {
		positions[i] = i
	}

	rand.Shuffle(len(positions), func(i, j int) {
		positions[i], positions[j] = positions[j], positions[i]
	})

	removed := 0
	for _, pos := range positions {
		if removed >= targetRemove {
			break
		}

		r, c := pos/9, pos%9
		backup := puzzle[r][c]
		puzzle[r][c] = 0

		testBoard := puzzle
		if countSolutions(&testBoard, 2) != 1 {
			puzzle[r][c] = backup
		} else {
			removed++
		}
	}

	return puzzle
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func enableCORS(w http.ResponseWriter, r *http.Request) {
	origin := r.Header.Get("Origin")
	if origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Vary", "Origin")
	} else {
		w.Header().Set("Access-Control-Allow-Origin", "*")
	}
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
}

func solveHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w, r)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, SolveResponse{Success: false, Error: "method not allowed"})
		return
	}

	var req SolveRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, SolveResponse{Success: false, Error: "invalid json"})
		return
	}

	board := req.Board
	if !isValidBoard(&board) {
		writeJSON(w, http.StatusOK, SolveResponse{Success: false, Error: "invalid board"})
		return
	}

	cands := buildCandidates(&board)
	ok := solve(&board, cands)
	if !ok {
		writeJSON(w, http.StatusOK, SolveResponse{Success: false, Error: "no solution found", Board: board})
		return
	}

	writeJSON(w, http.StatusOK, SolveResponse{Success: true, Board: board})
}

func randomHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w, r)
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, RandomResponse{Success: false, Error: "method not allowed"})
		return
	}

	level := r.URL.Query().Get("level")
	if level == "" {
		level = "easy"
	}

	board := createRandomPuzzle(level)
	writeJSON(w, http.StatusOK, RandomResponse{Success: true, Level: level, Board: board})
}

func healthHandler(w http.ResponseWriter, r *http.Request) {
	enableCORS(w, r)
	writeJSON(w, http.StatusOK, HealthResponse{Success: true, Message: "Sudoku Go API is running"})
}

func main() {
	rand.Seed(time.Now().UnixNano())

	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", healthHandler)
	mux.HandleFunc("/api/solve", solveHandler)
	mux.HandleFunc("/api/random", randomHandler)
	mux.Handle("/", http.FileServer(http.Dir(".")))

	fmt.Println("Sudoku app running at http://localhost:8080/sudoku.html")
	fmt.Println("GET /api/health")
	fmt.Println("POST /api/solve")
	fmt.Println("GET /api/random?level=easy|medium|hard")

	if err := http.ListenAndServe(":8080", mux); err != nil {
		panic(err)
	}
}
