#include "httplib.h"
#include <nlohmann/json.hpp>

#include <algorithm>
#include <array>
#include <cctype>
#include <ctime>
#include <functional>
#include <iostream>
#include <random>
#include <string>
#include <vector>

using json = nlohmann::json;

static constexpr int N = 9;
using Board = std::array<std::array<int, N>, N>;
using CandidateBoard = std::array<std::array<int, N>, N>;

struct SolveRequest {
    Board board{};
};

struct SolveResponse {
    bool success{};
    Board board{};
    std::string error{};
};

struct RandomResponse {
    bool success{};
    std::string level;
    Board board{};
    std::string error{};
};

struct HealthResponse {
    bool success{};
    std::string message;
};

static std::mt19937 rng(static_cast<unsigned>(std::time(nullptr)));

static int bit(int v) { return 1 << v; }

static int countBits(int x) {
    int count = 0;
    while (x > 0) {
        count += x & 1;
        x >>= 1;
    }
    return count;
}

static int lowestBit(int x) {
    for (int v = 1; v <= 9; ++v) {
        if (x & bit(v)) return v;
    }
    return 0;
}

static bool isValidBoard(const Board& board) {
    for (int r = 0; r < N; ++r) {
        bool seen[10] = {};
        for (int c = 0; c < N; ++c) {
            int v = board[r][c];
            if (v < 0 || v > 9) return false;
            if (v != 0) {
                if (seen[v]) return false;
                seen[v] = true;
            }
        }
    }

    for (int c = 0; c < N; ++c) {
        bool seen[10] = {};
        for (int r = 0; r < N; ++r) {
            int v = board[r][c];
            if (v != 0) {
                if (seen[v]) return false;
                seen[v] = true;
            }
        }
    }

    for (int br = 0; br < 3; ++br) {
        for (int bc = 0; bc < 3; ++bc) {
            bool seen[10] = {};
            for (int r = br * 3; r < br * 3 + 3; ++r) {
                for (int c = bc * 3; c < bc * 3 + 3; ++c) {
                    int v = board[r][c];
                    if (v != 0) {
                        if (seen[v]) return false;
                        seen[v] = true;
                    }
                }
            }
        }
    }

    return true;
}

static bool isSafe(const Board& board, int r, int c, int v) {
    for (int i = 0; i < N; ++i) {
        if (board[r][i] == v || board[i][c] == v) return false;
    }

    int br = (r / 3) * 3;
    int bc = (c / 3) * 3;
    for (int dr = 0; dr < 3; ++dr) {
        for (int dc = 0; dc < 3; ++dc) {
            if (board[br + dr][bc + dc] == v) return false;
        }
    }

    return true;
}

static std::vector<int> getPlainCandidates(const Board& board, int r, int c) {
    std::vector<int> result;
    if (board[r][c] != 0) return result;

    for (int v = 1; v <= 9; ++v) {
        if (isSafe(board, r, c, v)) result.push_back(v);
    }
    return result;
}

static std::pair<int, int> selectMRVPlain(const Board& board, bool& found) {
    int bestR = -1, bestC = -1, bestCount = 10;
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            if (board[r][c] == 0) {
                int cnt = static_cast<int>(getPlainCandidates(board, r, c).size());
                if (cnt < bestCount) {
                    bestCount = cnt;
                    bestR = r;
                    bestC = c;
                }
            }
        }
    }
    found = (bestR != -1);
    return {bestR, bestC};
}

static bool fillBoardRandom(Board& board) {
    bool found = false;
    auto [r, c] = selectMRVPlain(board, found);
    if (!found) return true;

    auto cands = getPlainCandidates(board, r, c);
    if (cands.empty()) return false;

    std::shuffle(cands.begin(), cands.end(), rng);

    for (int v : cands) {
        board[r][c] = v;
        if (fillBoardRandom(board)) return true;
        board[r][c] = 0;
    }
    return false;
}

static int countSolutions(Board& board, int limit) {
    bool found = false;
    auto [r, c] = selectMRVPlain(board, found);
    if (!found) return 1;

    auto cands = getPlainCandidates(board, r, c);
    if (cands.empty()) return 0;

    int total = 0;
    for (int v : cands) {
        board[r][c] = v;
        total += countSolutions(board, limit);
        board[r][c] = 0;
        if (total >= limit) return total;
    }
    return total;
}

static Board createSolvedBoard() {
    Board board{};
    fillBoardRandom(board);
    return board;
}

static int getRemovalTarget(const std::string& level) {
    if (level == "easy") return 38;
    if (level == "medium") return 46;
    if (level == "hard") return 52;
    return 46;
}

static Board createRandomPuzzle(const std::string& level) {
    Board solved = createSolvedBoard();
    Board puzzle = solved;
    int targetRemove = getRemovalTarget(level);

    std::vector<int> positions(81);
    for (int i = 0; i < 81; ++i) positions[i] = i;
    std::shuffle(positions.begin(), positions.end(), rng);

    int removed = 0;
    for (int pos : positions) {
        if (removed >= targetRemove) break;

        int r = pos / 9;
        int c = pos % 9;
        int backup = puzzle[r][c];
        puzzle[r][c] = 0;

        Board testBoard = puzzle;
        int solutions = countSolutions(testBoard, 2);
        if (solutions != 1) {
            puzzle[r][c] = backup;
        } else {
            ++removed;
        }
    }

    return puzzle;
}

static void writeJson(httplib::Response& res, int status, const json& payload) {
    res.status = status;
    res.set_header("Cache-Control", "no-store");
    res.set_content(payload.dump(), "application/json; charset=utf-8");
}

static json boardToJson(const Board& board) {
    json j = json::array();
    for (int r = 0; r < N; ++r) {
        json row = json::array();
        for (int c = 0; c < N; ++c) {
            row.push_back(board[r][c]);
        }
        j.push_back(row);
    }
    return j;
}

static bool jsonToBoard(const json& j, Board& board) {
    if (!j.is_array() || j.size() != 9) return false;
    for (int r = 0; r < 9; ++r) {
        if (!j[r].is_array() || j[r].size() != 9) return false;
        for (int c = 0; c < 9; ++c) {
            if (!j[r][c].is_number_integer()) return false;
            board[r][c] = j[r][c].get<int>();
        }
    }
    return true;
}

static void propagate(CandidateBoard& cands, const Board& board, int r, int c, int v) {
    int mask = ~bit(v);

    for (int col = 0; col < N; ++col) {
        if (board[r][col] == 0) cands[r][col] &= mask;
    }

    for (int row = 0; row < N; ++row) {
        if (board[row][c] == 0) cands[row][c] &= mask;
    }

    int br = (r / 3) * 3;
    int bc = (c / 3) * 3;
    for (int dr = 0; dr < 3; ++dr) {
        for (int dc = 0; dc < 3; ++dc) {
            int nr = br + dr;
            int nc = bc + dc;
            if (board[nr][nc] == 0) cands[nr][nc] &= mask;
        }
    }

    cands[r][c] = 0;
}

static CandidateBoard buildCandidates(const Board& board) {
    CandidateBoard cands{};
    int allMask = (1 << 10) - 2;

    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            if (board[r][c] == 0) cands[r][c] = allMask;
        }
    }

    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            int v = board[r][c];
            if (v != 0) propagate(cands, board, r, c, v);
        }
    }

    return cands;
}

static std::pair<int, int> selectMRV(const Board& board, const CandidateBoard& cands, bool& found) {
    int bestR = -1, bestC = -1, bestCount = 10;
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            if (board[r][c] == 0) {
                int cnt = countBits(cands[r][c]);
                if (cnt < bestCount) {
                    bestCount = cnt;
                    bestR = r;
                    bestC = c;
                }
            }
        }
    }
    found = (bestR != -1);
    return {bestR, bestC};
}

static bool solve(Board& board, CandidateBoard cands) {
    bool found = false;
    auto [r, c] = selectMRV(board, cands, found);
    if (!found) return true;
    if (cands[r][c] == 0) return false;

    int mask = cands[r][c];
    while (mask != 0) {
        int v = lowestBit(mask);
        mask &= ~bit(v);

        Board savedBoard = board;
        CandidateBoard savedCands = cands;

        board[r][c] = v;
        propagate(cands, board, r, c, v);

        if (solve(board, cands)) return true;

        board = savedBoard;
        cands = savedCands;
    }

    return false;
}

static void solveHandler(const httplib::Request& req, httplib::Response& res) {
    try {
        auto j = json::parse(req.body);

        Board board{};
        if (!j.contains("board") || !jsonToBoard(j["board"], board)) {
            writeJson(res, 400, json{{"success", false}, {"error", "invalid json"}});
            return;
        }

        if (!isValidBoard(board)) {
            writeJson(res, 200, json{{"success", false}, {"error", "invalid board"}, {"board", boardToJson(board)}});
            return;
        }

        CandidateBoard cands = buildCandidates(board);
        bool ok = solve(board, cands);

        if (!ok) {
            writeJson(res, 200, json{{"success", false}, {"error", "no solution found"}, {"board", boardToJson(board)}});
            return;
        }

        writeJson(res, 200, json{{"success", true}, {"board", boardToJson(board)}});
    } catch (...) {
        writeJson(res, 400, json{{"success", false}, {"error", "invalid json"}});
    }
}

static void randomHandler(const httplib::Request& req, httplib::Response& res) {
    std::string level = "easy";
    if (req.has_param("level")) level = req.get_param_value("level");

    Board board = createRandomPuzzle(level);
    writeJson(res, 200, json{
        {"success", true},
        {"level", level},
        {"board", boardToJson(board)}
    });
}

static void healthHandler(const httplib::Request&, httplib::Response& res) {
    writeJson(res, 200, json{
        {"success", true},
        {"message", "Sudoku C++ API is running"}
    });
}

int main() {
    httplib::Server svr;

    svr.set_mount_point("/", ".");

    svr.Get("/api/health", healthHandler);
    svr.Post("/api/solve", solveHandler);
    svr.Get("/api/random", randomHandler);

    std::cout << "Sudoku app running at http://localhost:8080/sudoku.html\n";
    std::cout << "GET /api/health\n";
    std::cout << "POST /api/solve\n";
    std::cout << "GET /api/random?level=easy|medium|hard\n";

    svr.listen("0.0.0.0", 8080);
    return 0;
}