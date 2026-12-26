/**
 * ============================================================================
 * MOCK EXAM ACTIVITY TRACKER, LOADER & SCORER (mock.js)
 * Quản lý hoạt động người dùng trong chế độ Thi thử mô phỏng (Vượt Bí Cảnh)
 * Tích hợp hệ thống Đa Môn Phái: tự động nhận diện currentSubject
 * Sẵn sàng xử lý schema mở rộng: single, multiple (có giới hạn lựa chọn),
 * true_false_items (nhiều mệnh đề Đúng/Sai), và drag_drop / ghép cặp
 * ============================================================================
 */

/**
 * Trả về mã môn học hiện tại trong ngữ cảnh Thi mô phỏng
 */
function getCurrentMockSubject() {
    if (typeof getCurrentSubject === 'function') {
        return getCurrentSubject(true);
    }
    try {
        if (typeof window !== 'undefined' && window.location && window.location.search) {
            const urlParams = new URLSearchParams(window.location.search);
            const sub = urlParams.get('subject');
            if (sub) return (typeof normalizeSubjectId === 'function') ? normalizeSubjectId(sub) : sub;
        }
        if (typeof localStorage !== 'undefined') {
            const saved = localStorage.getItem('currentSubject');
            if (saved) return (typeof normalizeSubjectId === 'function') ? normalizeSubjectId(saved) : saved;
        }
    } catch (e) {}
    return 'cnxhkh';
}

/**
 * Chuẩn hóa danh sách câu hỏi thi thử (tận dụng helper từ practice.js nếu đã nạp)
 * @param {Array} rawList
 * @returns {Array}
 */
function normalizeMockQuestions(rawList) {
    if (!Array.isArray(rawList)) return [];
    const normalized = (typeof normalizeQuestionsList === 'function')
        ? normalizeQuestionsList(rawList)
        : rawList;
    return (typeof groupQuestions === 'function') ? groupQuestions(normalized) : normalized;
}

/**
 * Chấm điểm toàn bộ bài thi mô phỏng dựa trên schema mở rộng
 * @param {Array} questions
 * @param {Object} userAnswers
 * @returns {{ correctCount: number, answeredCount: number, total: number, score: string }}
 */
function evaluateMockExam(questions, userAnswers = {}) {
    const list = Array.isArray(questions) ? questions : [];
    const total = list.length;
    let correctCount = 0;
    let answeredCount = 0;

    list.forEach(q => {
        const uAns = userAnswers[q.id];
        if (typeof scoreQuestionItem === 'function') {
            const res = scoreQuestionItem(q, uAns);
            if (res.isComplete) answeredCount++;
            correctCount += res.scoreRatio;
        } else if (uAns !== undefined && uAns !== null) {
            answeredCount++;
        }
    });

    const score = total > 0 ? ((correctCount / total) * 10).toFixed(1) : '0.0';
    return { correctCount, answeredCount, total, score };
}

/**
 * Gom toàn bộ câu hỏi của tất cả các chủ đề thuộc môn học để tạo đề thi mô phỏng
 * @param {string} subjectId Mã môn học ('cnxhkh' | 'lsd' | 'req')
 * @returns {Promise<Array>} Mảng câu hỏi tổng hợp
 */
async function loadMockQuestionsForSubject(subjectId) {
    const sub = subjectId || getCurrentMockSubject();
    let allQuestions = [];

    const cfg = (typeof getSubjectConfig === 'function') ? getSubjectConfig(sub) : null;
    const topicsCount = (cfg && cfg.topicsCount) ? cfg.topicsCount : 6;
    const folder = (cfg && cfg.folder) ? cfg.folder : `data/${sub}`;

    // Nạp động từ thư mục namespacing: ./data/${sub}/chude${i}.json
    for (let i = 1; i <= topicsCount; i++) {
        const topicNum = i;
        const dynamicUrl = `./${folder}/chude${topicNum}.json`;
        let loaded = false;

        try {
            const res = await fetch(dynamicUrl);
            if (res.ok) {
                const data = await res.json();
                const grouped = normalizeMockQuestions(data).map(q => ({
                    ...q,
                    id: `${sub}_cd${topicNum}_${q.id}`,
                    origId: q.id,
                    sourceTopic: topicNum
                }));
                allQuestions = allQuestions.concat(grouped);
                loaded = true;
            }
        } catch (e) {
            console.warn(`Lỗi đọc file ${dynamicUrl}:`, e);
        }

        // Fallback dự phòng nếu chạy ở môi trường file:// không hỗ trợ fetch
        if (!loaded && sub === 'lsd' && typeof window !== 'undefined' && window.DATA_LSD && window.DATA_LSD[topicNum]) {
            const rawList = window.DATA_LSD[topicNum];
            const grouped = normalizeMockQuestions(rawList).map(q => ({
                ...q,
                id: `lsd_cd${topicNum}_${q.id}`,
                origId: q.id,
                sourceTopic: topicNum
            }));
            allQuestions = allQuestions.concat(grouped);
        }
    }

    return allQuestions;
}

/**
 * Phát sóng thông tin câu hỏi trong chế độ Thi thử
 * Ví dụ: Đang thi Mô phỏng PT & QLYC - Câu 1/50
 * @param {number} currentQuestionIndex Vị trí câu hỏi hiện tại (0-indexed)
 * @param {number} totalQuestions Tổng số câu hỏi
 * @param {string} [topicId]
 * @param {string} [subjectId]
 */
function broadcastMockActivity(currentQuestionIndex, totalQuestions, topicId, subjectId) {
    const sub = subjectId || getCurrentMockSubject();
    let subName = 'CNXHKH';
    if (typeof getSubjectConfig === 'function') {
        const cfg = getSubjectConfig(sub);
        if (cfg) {
            subName = cfg.shortName || cfg.name || subName;
        }
    } else if (sub === 'lsd') {
        subName = 'Lịch sử Đảng';
    } else if (sub === 'req') {
        subName = 'PT & QLYC';
    }

    const questionNum = (currentQuestionIndex !== undefined ? currentQuestionIndex : 0) + 1;
    const total = totalQuestions || 0;
    let activityStr = '';

    if (topicId && topicId === 'tam-ma') {
        activityStr = `Đang thi Trảm Tâm Ma - Câu ${questionNum}/${total}`;
    } else if (topicId && topicId !== 'mock') {
        activityStr = `Đang thi Mô phỏng ${subName} - CĐ ${topicId} - Câu ${questionNum}/${total}`;
    } else {
        activityStr = `Đang thi Mô phỏng ${subName} - Câu ${questionNum}/${total}`;
    }

    if (typeof updateUserActivity === 'function') {
        updateUserActivity(activityStr);
    } else if (typeof window !== 'undefined' && window.FirebaseService && typeof window.FirebaseService.updateUserActivity === 'function') {
        window.FirebaseService.updateUserActivity(activityStr);
    }
}

/**
 * Reset về trạng thái Trang chủ khi thoát khỏi bài thi thử
 */
function resetMockActivity() {
    const homeStr = "Đang dạo bước Tông Môn";
    if (typeof updateUserActivity === 'function') {
        updateUserActivity(homeStr);
    } else if (typeof window !== 'undefined' && window.FirebaseService && typeof window.FirebaseService.updateUserActivity === 'function') {
        window.FirebaseService.updateUserActivity(homeStr);
    }
}

// Xuất hàm toàn cục
if (typeof window !== 'undefined') {
    window.getCurrentMockSubject = getCurrentMockSubject;
    window.normalizeMockQuestions = normalizeMockQuestions;
    window.evaluateMockExam = evaluateMockExam;
    window.loadMockQuestionsForSubject = loadMockQuestionsForSubject;
    window.broadcastMockActivity = broadcastMockActivity;
    window.resetMockActivity = resetMockActivity;

    if (typeof window.openMockSubjectModal === 'undefined' && typeof openMockSubjectModal === 'function') {
        window.openMockSubjectModal = openMockSubjectModal;
    }
    if (typeof window.startMockExam === 'undefined' && typeof startMockExam === 'function') {
        window.startMockExam = startMockExam;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        getCurrentMockSubject,
        normalizeMockQuestions,
        evaluateMockExam,
        loadMockQuestionsForSubject,
        broadcastMockActivity,
        resetMockActivity
    };
}
