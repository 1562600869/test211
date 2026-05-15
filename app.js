class CollaborativeEditor {
    constructor() {
        this.currentDocId = null;
        this.currentUser = document.getElementById('currentUser').value;
        this.documents = [];
        this.comments = [];
        this.histories = [];
        this.selection = null;
        this.activeThreadId = null;
        this.lastContent = '';
        
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadData();
        this.renderDocList();
        this.checkMentions();
    }

    bindEvents() {
        document.getElementById('currentUser').addEventListener('change', (e) => {
            this.currentUser = e.target.value;
            this.checkMentions();
        });

        document.getElementById('createDocBtn').addEventListener('click', () => {
            document.getElementById('createDocModal').classList.remove('hidden');
        });

        document.getElementById('confirmCreateDoc').addEventListener('click', () => {
            this.createDocument();
        });

        document.getElementById('saveBtn').addEventListener('click', () => {
            this.saveDocument();
        });

        document.getElementById('historyBtn').addEventListener('click', () => {
            this.showHistory();
        });

        document.getElementById('closeCommentPanel').addEventListener('click', () => {
            this.closeCommentPanel();
        });

        document.getElementById('addCommentBtn').addEventListener('click', () => {
            this.addComment();
        });

        const editor = document.getElementById('editor');
        editor.addEventListener('mouseup', () => {
            this.handleSelection();
        });

        editor.addEventListener('keyup', () => {
            this.handleContentChange();
        });

        editor.addEventListener('input', () => {
            this.handleContentChange();
        });

        document.querySelectorAll('.close-modal').forEach(btn => {
            btn.addEventListener('click', () => {
                btn.closest('.modal').classList.add('hidden');
            });
        });

        document.getElementById('commentInput').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.addComment();
            }
        });
    }

    async loadData() {
        try {
            const docsRes = await fetch('/api/documents');
            this.documents = await docsRes.json();
            
            const commentsRes = await fetch('/api/comments');
            this.comments = await commentsRes.json();
            
            const historyRes = await fetch('/api/histories');
            this.histories = await historyRes.json();
        } catch (e) {
            console.error('加载数据失败:', e);
        }
        this.renderDocList();
    }

    renderDocList() {
        const docList = document.getElementById('docList');
        docList.innerHTML = '';
        
        this.documents.forEach(doc => {
            const item = document.createElement('div');
            item.className = `doc-item ${doc.id === this.currentDocId ? 'active' : ''}`;
            item.innerHTML = `
                <div class="doc-item-title">${doc.title}</div>
                <div class="doc-item-date">${new Date(doc.updatedAt).toLocaleString()}</div>
            `;
            item.addEventListener('click', () => {
                this.loadDocument(doc.id);
            });
            docList.appendChild(item);
        });
    }

    async createDocument() {
        const title = document.getElementById('newDocTitle').value.trim();
        if (!title) return;

        try {
            const response = await fetch('/api/documents', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title,
                    content: '',
                    author: this.currentUser
                })
            });
            const newDoc = await response.json();
            this.documents.push(newDoc);
            document.getElementById('createDocModal').classList.add('hidden');
            document.getElementById('newDocTitle').value = '';
            this.renderDocList();
            this.loadDocument(newDoc.id);
        } catch (e) {
            console.error('创建文档失败:', e);
        }
    }

    async loadDocument(docId) {
        this.currentDocId = docId;
        const doc = this.documents.find(d => d.id === docId);
        if (!doc) return;

        document.getElementById('docTitle').value = doc.title;
        document.getElementById('editor').textContent = doc.content;
        this.lastContent = doc.content;
        
        this.renderDocList();
        this.renderCommentHighlights();
    }

    async saveDocument() {
        if (!this.currentDocId) return;

        const title = document.getElementById('docTitle').value.trim();
        const content = document.getElementById('editor').textContent;
        const doc = this.documents.find(d => d.id === this.currentDocId);

        if (doc.content !== content || doc.title !== title) {
            const contentDiff = content.length - doc.content.length;
            if (contentDiff !== 0 && doc.content) {
                this.adjustCommentPositions(doc.content, content);
            }

            try {
                await fetch(`/api/documents/${this.currentDocId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        title,
                        content,
                        author: this.currentUser
                    })
                });

                doc.title = title;
                doc.content = content;
                doc.updatedAt = new Date().toISOString();
                this.lastContent = content;

                this.renderDocList();
                this.renderCommentHighlights();
                alert('保存成功！');
            } catch (e) {
                console.error('保存失败:', e);
            }
        }
    }

    adjustCommentPositions(oldContent, newContent) {
        const docComments = this.comments.filter(c => c.docId === this.currentDocId);
        
        const changes = this.findChanges(oldContent, newContent);
        
        changes.forEach(change => {
            docComments.forEach(comment => {
                this.adjustSingleComment(comment, change);
            });
        });

        docComments.forEach(comment => {
            if (comment.startChar < 0) comment.startChar = 0;
            if (comment.endChar < comment.startChar) comment.endChar = comment.startChar;
            if (comment.endChar > newContent.length) comment.endChar = newContent.length;
        });
    }

    adjustSingleComment(comment, change) {
        const cStart = comment.startChar;
        const cEnd = comment.endChar;
        const delStart = change.delStart;
        const delEnd = change.delEnd;
        const insertText = change.insertText;
        
        if (insertText) {
            const insertLen = insertText.length;
            if (delStart <= cStart) {
                comment.startChar = cStart + insertLen;
                comment.endChar = cEnd + insertLen;
            } else if (delStart < cEnd) {
                const overlapStart = Math.max(delStart, cStart);
                const overlapEnd = Math.min(delEnd, cEnd);
                const overlapLen = overlapEnd - overlapStart;
                comment.startChar = Math.max(cStart, delStart);
                comment.endChar = Math.max(cEnd - overlapLen + insertLen, comment.startChar);
            }
        } else {
            const deletionLen = delEnd - delStart;
            if (delEnd <= cStart) {
                comment.startChar = cStart - deletionLen;
                comment.endChar = cEnd - deletionLen;
            } else if (delStart < cEnd) {
                comment.startChar = Math.max(cStart, delStart);
                comment.endChar = Math.max(cEnd - deletionLen, comment.startChar);
            }
        }
    }

    findChanges(oldText, newText) {
        const changes = [];
        let i = 0, j = 0;
        const m = oldText.length, n = newText.length;
        
        while (i < m || j < n) {
            if (i < m && j < n && oldText[i] === newText[j]) {
                i++;
                j++;
            } else {
                const startI = i, startJ = j;
                
                while (i < m && (j >= n || oldText[i] !== newText[j])) {
                    i++;
                }
                
                while (j < n && (i >= m || oldText[i] !== newText[j])) {
                    j++;
                }
                
                if (i === m || j === n) {
                    const insertText = j < n ? newText.substring(startJ) : '';
                    changes.push({
                        delStart: startI,
                        delEnd: m,
                        insertText: insertText
                    });
                    break;
                }
                
                const insertText = newText.substring(startJ, j);
                changes.push({
                    delStart: startI,
                    delEnd: i,
                    insertText: insertText
                });
            }
        }
        
        if (changes.length === 0) {
            changes.push({
                delStart: 0,
                delEnd: m,
                insertText: newText
            });
        }
        
        return changes;
    }

    handleContentChange() {
        const currentContent = document.getElementById('editor').textContent;
        if (currentContent !== this.lastContent) {
            this.renderCommentHighlights();
        }
    }

    handleSelection() {
        const selection = window.getSelection();
        if (!selection.rangeCount) return;

        const range = selection.getRangeAt(0);
        const editor = document.getElementById('editor');

        if (!editor.contains(range.commonAncestorContainer)) return;

        const selectedText = selection.toString().trim();
        if (!selectedText) return;

        const preRange = document.createRange();
        preRange.selectNodeContents(editor);
        preRange.setEnd(range.startContainer, range.startOffset);
        const startChar = preRange.toString().length;
        const endChar = startChar + selectedText.length;

        this.selection = { startChar, endChar, text: selectedText };
        this.showCommentPanel(selectedText);
    }

    showCommentPanel(selectedText) {
        document.getElementById('commentPanel').classList.remove('hidden');
        document.getElementById('selectedText').textContent = `"${selectedText}"`;
        this.activeThreadId = null;
        this.renderCommentThreads();
    }

    closeCommentPanel() {
        document.getElementById('commentPanel').classList.add('hidden');
        this.selection = null;
        this.activeThreadId = null;
        window.getSelection().removeAllRanges();
    }

    renderCommentThreads() {
        const container = document.getElementById('commentThreads');
        container.innerHTML = '';

        let threads = [];
        
        if (this.selection) {
            threads = this.comments.filter(c => 
                c.docId === this.currentDocId &&
                c.startChar === this.selection.startChar &&
                c.endChar === this.selection.endChar
            );
        } else if (this.activeThreadId) {
            threads = this.comments.filter(c => c.id === this.activeThreadId);
        }

        threads.forEach(thread => {
            this.renderThread(container, thread);
        });
    }

    renderThread(container, thread) {
        const threadEl = document.createElement('div');
        threadEl.className = `comment-thread ${thread.status === 'resolved' ? 'resolved' : ''}`;
        
        threadEl.innerHTML = `
            <div class="comment">
                <div class="comment-author">${this.getUserName(thread.author)}</div>
                <div class="comment-text">${this.formatMentions(thread.content)}</div>
                <div class="comment-time">${new Date(thread.createdAt).toLocaleString()}</div>
            </div>
        `;

        if (thread.replies && thread.replies.length > 0) {
            thread.replies.forEach(reply => {
                const replyEl = document.createElement('div');
                replyEl.className = 'comment';
                replyEl.style.marginLeft = '1rem';
                replyEl.innerHTML = `
                    <div class="comment-author">${this.getUserName(reply.author)}</div>
                    <div class="comment-text">${this.formatMentions(reply.content)}</div>
                    <div class="comment-time">${new Date(reply.createdAt).toLocaleString()}</div>
                `;
                threadEl.appendChild(replyEl);
            });
        }

        const actionsEl = document.createElement('div');
        actionsEl.className = 'thread-actions';
        actionsEl.innerHTML = `
            <button class="btn btn-small btn-secondary resolve-btn">
                ${thread.status === 'resolved' ? '重新打开' : '解决'}
            </button>
            <button class="btn btn-small btn-secondary reply-btn">回复</button>
        `;
        threadEl.appendChild(actionsEl);

        actionsEl.querySelector('.resolve-btn').addEventListener('click', () => {
            this.toggleResolve(thread.id);
        });

        actionsEl.querySelector('.reply-btn').addEventListener('click', () => {
            this.showReplyInput(threadEl, thread.id);
        });

        container.appendChild(threadEl);
    }

    showReplyInput(threadEl, threadId) {
        const existingInput = threadEl.querySelector('.reply-input-container');
        if (existingInput) {
            existingInput.remove();
            return;
        }

        const container = document.createElement('div');
        container.className = 'reply-input-container';
        container.innerHTML = `
            <textarea class="reply-input" placeholder="输入回复..."></textarea>
            <div style="display: flex; justify-content: flex-end; margin-top: 0.5rem;">
                <button class="btn btn-small btn-primary submit-reply">提交</button>
            </div>
        `;
        threadEl.appendChild(container);

        container.querySelector('.submit-reply').addEventListener('click', async () => {
            const textarea = container.querySelector('.reply-input');
            const content = textarea.value.trim();
            if (!content) return;

            const reply = {
                id: Date.now().toString(),
                author: this.currentUser,
                content,
                createdAt: new Date().toISOString()
            };

            const thread = this.comments.find(c => c.id === threadId);
            if (thread) {
                if (!thread.replies) thread.replies = [];
                thread.replies.push(reply);

                await fetch(`/api/comments/${threadId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(thread)
                });

                this.checkMentionsInContent(content, threadId);
                this.renderCommentThreads();
            }
        });
    }

    async toggleResolve(threadId) {
        const thread = this.comments.find(c => c.id === threadId);
        if (thread) {
            thread.status = thread.status === 'resolved' ? 'open' : 'resolved';
            
            await fetch(`/api/comments/${threadId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(thread)
            });

            this.renderCommentThreads();
            this.renderCommentHighlights();
        }
    }

    formatMentions(text) {
        return text.replace(/@(\S+)/g, '<span class="mention">@$1</span>');
    }

    getUserName(userId) {
        const users = {
            'user1': '张三',
            'user2': '李四',
            'user3': '王五'
        };
        return users[userId] || userId;
    }

    async addComment() {
        const input = document.getElementById('commentInput');
        const content = input.value.trim();
        if (!content || !this.selection) return;

        const comment = {
            id: Date.now().toString(),
            docId: this.currentDocId,
            author: this.currentUser,
            content,
            startChar: this.selection.startChar,
            endChar: this.selection.endChar,
            selectedText: this.selection.text,
            status: 'open',
            replies: [],
            createdAt: new Date().toISOString()
        };

        try {
            await fetch('/api/comments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(comment)
            });

            this.comments.push(comment);
            input.value = '';
            this.renderCommentThreads();
            this.renderCommentHighlights();
            this.checkMentionsInContent(content, comment.id);
        } catch (e) {
            console.error('添加评论失败:', e);
        }
    }

    renderCommentHighlights() {
        const editor = document.getElementById('editor');
        const content = editor.textContent;
        const docComments = this.comments.filter(c => c.docId === this.currentDocId);

        const events = [];
        docComments.forEach(comment => {
            events.push({ pos: comment.startChar, type: 'start', commentId: comment.id, status: comment.status });
            events.push({ pos: comment.endChar, type: 'end', commentId: comment.id });
        });

        events.sort((a, b) => {
            if (a.pos !== b.pos) return a.pos - b.pos;
            return a.type === 'end' ? -1 : 1;
        });

        let highlighted = '';
        let lastPos = 0;
        const activeComments = new Set();
        let activeStatus = null;

        events.forEach(event => {
            if (event.pos > lastPos) {
                const segmentText = content.substring(lastPos, event.pos);
                if (activeComments.size > 0) {
                    const commentIds = Array.from(activeComments).join(',');
                    highlighted += `<span class="comment-highlight ${activeStatus}" data-comment-ids="${commentIds}">${this.escapeHtml(segmentText)}</span>`;
                } else {
                    highlighted += this.escapeHtml(segmentText);
                }
            }

            if (event.type === 'start') {
                activeComments.add(event.commentId);
                activeStatus = event.status;
            } else {
                activeComments.delete(event.commentId);
            }

            lastPos = event.pos;
        });

        if (lastPos < content.length) {
            highlighted += this.escapeHtml(content.substring(lastPos));
        }

        editor.innerHTML = highlighted || '';

        editor.querySelectorAll('.comment-highlight').forEach(span => {
            span.addEventListener('click', (e) => {
                e.stopPropagation();
                const commentIds = span.dataset.commentIds.split(',');
                if (commentIds.length > 0) {
                    const commentId = commentIds[0];
                    this.activeThreadId = commentId;
                    const comment = this.comments.find(c => c.id === commentId);
                    if (comment) {
                        this.showCommentPanel(comment.selectedText);
                        this.activeThreadId = commentId;
                        this.renderCommentThreads();
                    }
                }
            });
        });
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    checkMentions() {
        const mentionsList = document.getElementById('mentionsList');
        mentionsList.innerHTML = '';

        const userMentions = [];
        const userName = this.getUserName(this.currentUser);

        this.comments.forEach(comment => {
            if (comment.content.includes(`@${userName}`)) {
                userMentions.push({ comment, type: 'comment' });
            }
            if (comment.replies) {
                comment.replies.forEach(reply => {
                    if (reply.content.includes(`@${userName}`)) {
                        userMentions.push({ comment, reply, type: 'reply' });
                    }
                });
            }
        });

        userMentions.forEach(({ comment, reply, type }) => {
            const doc = this.documents.find(d => d.id === comment.docId);
            const item = document.createElement('div');
            item.className = 'mention-item';
            item.innerHTML = `
                <div><strong>${doc ? doc.title : '未知文档'}</strong></div>
                <div>${this.getUserName(type === 'reply' ? reply.author : comment.author)} 提到了你</div>
                <div style="font-size: 0.75rem; margin-top: 0.25rem; color: #9ca3af;">
                    ${type === 'reply' ? reply.content : comment.content}
                </div>
            `;
            item.addEventListener('click', () => {
                this.loadDocument(comment.docId);
                this.activeThreadId = comment.id;
                this.showCommentPanel(comment.selectedText);
                this.activeThreadId = comment.id;
                this.renderCommentThreads();
            });
            mentionsList.appendChild(item);
        });
    }

    checkMentionsInContent(content, commentId) {
        this.checkMentions();
    }

    async showHistory() {
        if (!this.currentDocId) return;

        const modal = document.getElementById('historyModal');
        const historyList = document.getElementById('historyList');
        historyList.innerHTML = '';

        try {
            const response = await fetch(`/api/histories/${this.currentDocId}`);
            const histories = await response.json();

            histories.forEach((history, idx) => {
                const item = document.createElement('div');
                item.className = 'history-item';
                item.innerHTML = `
                    <div class="history-version">版本 ${histories.length - idx}</div>
                    <div class="history-date">${new Date(history.createdAt).toLocaleString()}</div>
                    <div class="history-preview">${history.content.substring(0, 100)}...</div>
                `;
                item.addEventListener('click', () => {
                    document.getElementById('editor').textContent = history.content;
                    this.lastContent = history.content;
                    this.renderCommentHighlights();
                    modal.classList.add('hidden');
                });
                historyList.appendChild(item);
            });
        } catch (e) {
            console.error('加载历史失败:', e);
        }

        modal.classList.remove('hidden');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new CollaborativeEditor();
});