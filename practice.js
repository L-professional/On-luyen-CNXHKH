/**
 * ============================================================================
 * PRACTICE ACTIVITY TRACKER, LOADER & EXTENDED SCHEMA ENGINE (practice.js)
 * Quản lý hoạt động người dùng trong chế độ Ôn luyện (Luyện khí)
 * Tích hợp hệ thống Đa Môn Phái: tự động nhận diện currentSubject
 * Hỗ trợ schema mở rộng: single, multiple (kèm giới hạn lựa chọn),
 * true_false_items (nhiều mệnh đề Đúng/Sai), và drag_drop / ghép cặp
 * ============================================================================
 */

/**
 * Chuẩn hóa đáp án của 1 mệnh đề Đúng/Sai về 0 (Đúng) hoặc 1 (Sai)
 * @param {*} rawVal
 * @returns {number} 0 (Đúng) | 1 (Sai)
 */
function normalizeTrueFalseValue(rawVal) {
    if (Array.isArray(rawVal)) return normalizeTrueFalseValue(rawVal[0]);
    if (rawVal === true || rawVal === 0) return 0;
    if (rawVal === false || rawVal === 1) return 1;
    if (typeof rawVal === 'string') {
        const s = rawVal.trim().toLowerCase();
        if (s === 'true' || s === '0' || s === 'đúng' || s === 'dung' || s === 'đ' || s === 'd') return 0;
        if (s === 'false' || s === '1' || s === 'sai' || s === 's') return 1;
    }
    return 0;
}

/**
 * Trả về giới hạn số lượng đáp án được phép/cần chọn cho câu hỏi multiple
 * Ưu tiên: maxSelections -> requiredSelections -> selectCount -> correctAnswers.length
 * @param {Object} q
 * @returns {number}
 */
function getQuestionSelectionLimit(q) {
    if (!q || typeof q !== 'object') return 1;
    const explicit = [q.maxSelections, q.requiredSelections, q.selectCount]
        .map(v => parseInt(v, 10))
        .find(v => Number.isInteger(v) && v > 0);
    if (explicit) return explicit;
    if (Array.isArray(q.correctAnswers) && q.correctAnswers.length > 0) return q.correctAnswers.length;
    if (Array.isArray(q.correct) && q.correct.length > 0) return q.correct.length;
    return 1;
}

/**
 * Chuẩn hóa 1 cặp drag_drop / ghép cặp mà KHÔNG làm ảnh hưởng schema cũ (dropZone / dragItem)
 * @param {Object} pair
 * @returns {Object}
 */
function normalizeMatchPair(pair) {
    if (!pair || typeof pair !== 'object') return { dragItem: '', dropZone: '' };
    // Giữ nguyên định dạng gốc của cnxhkh và lsd nếu đã có đủ dropZone & dragItem
    if (pair.dropZone !== undefined && pair.dragItem !== undefined) {
        return {
            ...pair,
            dragItem: String(pair.dragItem),
            dropZone: String(pair.dropZone)
        };
    }
    // Hỗ trợ alias mở rộng cho các môn mới (vd: req): left/right, prompt/match, term/definition, source/target
    const dragItem = pair.dragItem ?? pair.left ?? pair.prompt ?? pair.term ?? pair.source ?? pair.item ?? '';
    const dropZone = pair.dropZone ?? pair.right ?? pair.match ?? pair.definition ?? pair.target ?? pair.zone ?? '';
    return {
        ...pair,
        dragItem: String(dragItem),
        dropZone: String(dropZone)
    };
}

/**
 * Chuẩn hóa một câu hỏi sang định dạng thống nhất mà renderer và bộ chấm điểm hỗ trợ
 * Không làm vỡ dữ liệu hiện có của cnxhkh và lsd
 * @param {Object} q
 * @returns {Object}
 */
function normalizeQuestionItem(q) {
    if (!q || typeof q !== 'object') return q;

    const rawType = String(q.type || '').trim().toLowerCase();

    // 1. Dạng mở rộng true_false_items (nhiều mệnh đề Đúng/Sai trong cùng 1 câu hỏi)
    if (rawType === 'true_false_items' || (Array.isArray(q.items) && q.items.length > 0 && rawType !== 'drag_drop' && rawType !== 'matching')) {
        const subQuestions = q.items.map((item, idx) => {
            if (typeof item === 'string') {
                return {
                    id: `${q.id}_item_${idx}`,
                    label: String.fromCharCode(97 + idx),
                    question: item,
                    cleanText: item,
                    options: ['Đúng', 'Sai'],
                    correctAnswers: [0],
                    correctAnswer: 0,
                    explanation: ''
                };
            }
            const statement = item.cleanText ?? item.text ?? item.statement ?? item.question ?? item.content ?? '';
            const rawAnswer = (item.correctAnswers !== undefined) ? item.correctAnswers
                : (item.correctAnswer !== undefined) ? item.correctAnswer
                : (item.answer !== undefined) ? item.answer
                : (item.isTrue !== undefined) ? item.isTrue
                : (item.correct !== undefined) ? item.correct : 0;
            const normalizedAns = normalizeTrueFalseValue(rawAnswer);
            return {
                ...item,
                id: item.id !== undefined ? item.id : `${q.id}_item_${idx}`,
                label: item.label || String.fromCharCode(97 + idx),
                question: statement,
                cleanText: String(statement).trim(),
                options: ['Đúng', 'Sai'],
                correctAnswers: [normalizedAns],
                correctAnswer: normalizedAns,
                explanation: item.explanation || ''
            };
        });

        const prefixMatch = String(q.question || '').match(/^(Câu\s*\d+[a-z]?)/i);
        return {
            ...q,
            type: 'grouped_true_false',
            originalType: 'true_false_items',
            groupPrefix: q.groupPrefix || (prefixMatch ? prefixMatch[1] : ''),
            subQuestions
        };
    }

    // 2. Dạng drag_drop / matching (ghép cặp)
    if (rawType === 'drag_drop' || rawType === 'matching' || (Array.isArray(q.pairs) && q.pairs.length > 0)) {
        const pairs = Array.isArray(q.pairs) ? q.pairs.map(normalizeMatchPair) : [];
        return {
            ...q,
            type: 'drag_drop',
            originalType: rawType || 'drag_drop',
            pairs
        };
    }

    // 3. Dạng multiple (kèm giới hạn số lượng lựa chọn maxSelections / requiredSelections / selectCount)
    if (rawType === 'multiple') {
        const correctList = Array.isArray(q.correctAnswers)
            ? q.correctAnswers
            : (Array.isArray(q.correct) ? q.correct : (typeof q.correctAnswers === 'number' ? [q.correctAnswers] : []));
        const selectionLimit = getQuestionSelectionLimit({ ...q, correctAnswers: correctList });
        return {
            ...q,
            type: 'multiple',
            correctAnswers: correctList,
            maxSelections: selectionLimit,
            requiredSelections: selectionLimit
        };
    }

    // 4. Dạng single / true_false đơn / các dạng khác: giữ nguyên tương thích ngược
    return q;
}

/**
 * Chuẩn hóa toàn bộ danh sách câu hỏi thô
 * @param {Array} list
 * @returns {Array}
 */
function normalizeQuestionsList(list) {
    if (!Array.isArray(list)) return [];
    return list.map(normalizeQuestionItem);
}

/**
 * Chấm điểm độc lập 1 câu hỏi (hỗ trợ cả single, multiple, grouped_true_false / true_false_items, drag_drop)
 * @param {Object} rawQ
 * @param {*} userAns
 * @returns {{ isCorrect: boolean, scoreRatio: number, isComplete: boolean }}
 */
function scoreQuestionItem(rawQ, userAns) {
    const q = normalizeQuestionItem(rawQ);
    if (!q || userAns === undefined || userAns === null) {
        return { isCorrect: false, scoreRatio: 0, isComplete: false };
    }

    const norm = v => String(v ?? '').trim().toLowerCase();

    // Nhiều mệnh đề Đúng/Sai (grouped_true_false / true_false_items)
    if (q.type === 'grouped_true_false' || (Array.isArray(q.subQuestions) && q.subQuestions.length > 0)) {
        if (typeof userAns !== 'object' || Array.isArray(userAns)) {
            return { isCorrect: false, scoreRatio: 0, isComplete: false };
        }
        const subTotal = q.subQuestions.length;
        const answeredSub = q.subQuestions.filter((_, idx) => userAns[idx] !== undefined && userAns[idx] !== null).length;
        let subCorrect = 0;
        q.subQuestions.forEach((sq, idx) => {
            const cVal = Array.isArray(sq.correctAnswers) ? sq.correctAnswers[0] : (sq.correctAnswer ?? 0);
            if (userAns[idx] !== undefined && userAns[idx] !== null && norm(userAns[idx]) === norm(cVal)) {
                subCorrect++;
            }
        });
        const isComplete = answeredSub >= subTotal;
        const scoreRatio = subTotal > 0 ? (subCorrect / subTotal) : 0;
        return { isCorrect: isComplete && subCorrect === subTotal, scoreRatio, isComplete };
    }

    // Kéo thả / ghép cặp (drag_drop / matching)
    if (q.type === 'drag_drop' && Array.isArray(q.pairs)) {
        if (typeof userAns !== 'object' || Array.isArray(userAns)) {
            return { isCorrect: false, scoreRatio: 0, isComplete: false };
        }
        const totalPairs = q.pairs.length;
        const answeredPairs = q.pairs.filter((_, idx) => userAns[idx] !== undefined && userAns[idx] !== null && userAns[idx] !== '').length;
        let allCorrect = totalPairs > 0;
        q.pairs.forEach((p, idx) => {
            if (norm(userAns[idx]) !== norm(p.dropZone)) allCorrect = false;
        });
        const isComplete = answeredPairs >= totalPairs;
        return { isCorrect: isComplete && allCorrect, scoreRatio: (isComplete && allCorrect) ? 1 : 0, isComplete };
    }

    // Trắc nghiệm nhiều đáp án (multiple)
    const correctList = Array.isArray(q.correctAnswers)
        ? q.correctAnswers
        : (Array.isArray(q.correct) ? q.correct : (typeof q.correctAnswers === 'number' ? [q.correctAnswers] : [q.correctAnswer ?? 0]));
    if (q.type === 'multiple' || correctList.length > 1) {
        if (!Array.isArray(userAns) || userAns.length === 0) {
            return { isCorrect: false, scoreRatio: 0, isComplete: false };
        }
        const requiredCount = getQuestionSelectionLimit({ ...q, correctAnswers: correctList });
        const s1 = [...new Set(userAns.map(norm))].sort().join(',');
        const s2 = [...new Set(correctList.map(norm))].sort().join(',');
        const isMatch = s1 === s2 && userAns.length === correctList.length;
        return { isCorrect: isMatch, scoreRatio: isMatch ? 1 : 0, isComplete: userAns.length >= requiredCount };
    }

    // Trắc nghiệm 1 đáp án / Đúng Sai đơn / Điền từ
    const cVal = correctList.length > 0 ? correctList[0] : (q.correctAnswer ?? 0);
    const isMatch = norm(userAns) === norm(cVal);
    return { isCorrect: isMatch, scoreRatio: isMatch ? 1 : 0, isComplete: true };
}

/**
 * Trả về mã môn học hiện tại trong ngữ cảnh Ôn luyện
 */
function getCurrentPracticeSubject() {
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
 * Nạp mảng câu hỏi ôn tập theo môn học và chủ đề
 * @param {string} subjectId Mã môn học ('cnxhkh' | 'lsd' | 'req')
 * @param {number|string} topicId Mã chủ đề (1..6)
 * @returns {Promise<Array>} Mảng câu hỏi đã chuẩn hóa
 */
async function loadPracticeQuestionsForSubject(subjectId, topicId) {
    const sub = subjectId || getCurrentPracticeSubject();
    const tid = parseInt(topicId, 10) || 1;

    try {
        // Nạp động từ thư mục namespacing: ./data/${sub}/chude${tid}.json
        const res = await fetch(`./data/${sub}/chude${tid}.json`);
        if (res.ok) {
            const raw = await res.json();
            return normalizeQuestionsList(raw);
        }
    } catch (e) {
        console.warn(`Lỗi fetch ./data/${sub}/chude${tid}.json:`, e);
    }

    // Fallback dự phòng nếu chạy ở môi trường file:// không hỗ trợ fetch
    if (sub === 'lsd' && typeof window !== 'undefined' && window.DATA_LSD && window.DATA_LSD[tid]) {
        return normalizeQuestionsList(JSON.parse(JSON.stringify(window.DATA_LSD[tid])));
    }
    return [];
}

/**
 * Phát sóng thông tin câu hỏi trong chế độ Ôn tập
 * Mỗi khi đổi môn, đổi chủ đề hoặc chuyển câu hỏi -> cập nhật Real-time:
 * Ví dụ: Đang ôn PT & QLYC - CĐ 1 - Câu 1/40
 * @param {string|number} topicId Mã chủ đề ôn tập
 * @param {number} currentQuestionIndex Vị trí câu hỏi hiện tại (0-indexed)
 * @param {number} totalQuestions Tổng số câu hỏi
 * @param {string} [subjectId] Mã môn học tùy chọn
 */
function broadcastPracticeActivity(topicId, currentQuestionIndex, totalQuestions, subjectId) {
    const sub = subjectId || getCurrentPracticeSubject();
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

    if (String(topicId).toLowerCase() === 'tam-ma') {
        activityStr = `Đang trảm Tâm Ma - Câu ${questionNum}/${total}`;
    } else {
        activityStr = `Đang ôn ${subName} - CĐ ${topicId} - Câu ${questionNum}/${total}`;
    }

    if (typeof updateUserActivity === 'function') {
        updateUserActivity(activityStr);
    } else if (typeof window !== 'undefined' && window.FirebaseService && typeof window.FirebaseService.updateUserActivity === 'function') {
        window.FirebaseService.updateUserActivity(activityStr);
    }
}

/**
 * Reset về trạng thái Trang chủ khi thoát khỏi bài ôn tập
 */
function resetPracticeActivity() {
    const homeStr = "Đang dạo bước Tông Môn";
    if (typeof updateUserActivity === 'function') {
        updateUserActivity(homeStr);
    } else if (typeof window !== 'undefined' && window.FirebaseService && typeof window.FirebaseService.updateUserActivity === 'function') {
        window.FirebaseService.updateUserActivity(homeStr);
    }
}

// Xuất hàm toàn cục
if (typeof window !== 'undefined') {
    window.normalizeTrueFalseValue = normalizeTrueFalseValue;
    window.getQuestionSelectionLimit = getQuestionSelectionLimit;
    window.normalizeMatchPair = normalizeMatchPair;
    window.normalizeQuestionItem = normalizeQuestionItem;
    window.normalizeQuestionsList = normalizeQuestionsList;
    window.scoreQuestionItem = scoreQuestionItem;
    window.getCurrentPracticeSubject = getCurrentPracticeSubject;
    window.loadPracticeQuestionsForSubject = loadPracticeQuestionsForSubject;
    window.broadcastPracticeActivity = broadcastPracticeActivity;
    window.resetPracticeActivity = resetPracticeActivity;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        normalizeTrueFalseValue,
        getQuestionSelectionLimit,
        normalizeMatchPair,
        normalizeQuestionItem,
        normalizeQuestionsList,
        scoreQuestionItem,
        getCurrentPracticeSubject,
        loadPracticeQuestionsForSubject,
        broadcastPracticeActivity,
        resetPracticeActivity
    };
}
