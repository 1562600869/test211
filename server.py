#!/usr/bin/env python3
import json
import os
import urllib.parse
from http.server import HTTPServer, BaseHTTPRequestHandler
from datetime import datetime

DATA_DIR = 'data'

def init_data():
    if not os.path.exists(DATA_DIR):
        os.makedirs(DATA_DIR)
    
    for file_name in ['documents.json', 'comments.json', 'histories.json']:
        file_path = os.path.join(DATA_DIR, file_name)
        if not os.path.exists(file_path):
            with open(file_path, 'w', encoding='utf-8') as f:
                json.dump([], f)

def load_data(file_name):
    file_path = os.path.join(DATA_DIR, file_name)
    with open(file_path, 'r', encoding='utf-8') as f:
        return json.load(f)

def save_data(file_name, data):
    file_path = os.path.join(DATA_DIR, file_name)
    with open(file_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def get_utf16_offset(text, pos):
    return len(text[:pos].encode('utf-16-le')) // 2

def adjust_comment_position(comment, del_start, del_end, insert_text):
    c_start = comment['startChar']
    c_end = comment['endChar']
    
    if insert_text:
        insert_len = len(insert_text)
        if del_start <= c_start:
            comment['startChar'] = c_start + insert_len
            comment['endChar'] = c_end + insert_len
        elif del_start < c_end:
            overlap_start = max(del_start, c_start)
            overlap_end = min(del_end, c_end)
            overlap_len = overlap_end - overlap_start
            comment['startChar'] = max(c_start, del_start)
            comment['endChar'] = max(c_end - overlap_len + insert_len, comment['startChar'])
    else:
        deletion_len = del_end - del_start
        if del_end <= c_start:
            comment['startChar'] = c_start - deletion_len
            comment['endChar'] = c_end - deletion_len
        elif del_start < c_end:
            comment['startChar'] = max(c_start, del_start)
            comment['endChar'] = max(c_end - deletion_len, comment['startChar'])

def find_changes(old_text, new_text):
    changes = []
    i = j = 0
    m, n = len(old_text), len(new_text)
    
    while i < m or j < n:
        if i < m and j < n and old_text[i] == new_text[j]:
            i += 1
            j += 1
        else:
            start_i, start_j = i, j
            
            while i < m and (j >= n or old_text[i] != new_text[j]):
                i += 1
            
            while j < n and (i >= m or old_text[i] != new_text[j]):
                j += 1
            
            if i == m or j == n:
                insert_text = new_text[start_j:] if j < n else ''
                changes.append({
                    'del_start': start_i,
                    'del_end': m,
                    'insert_text': insert_text
                })
                break
            
            insert_text = new_text[start_j:j]
            changes.append({
                'del_start': start_i,
                'del_end': i,
                'insert_text': insert_text
            })
    
    if not changes:
        changes.append({
            'del_start': 0,
            'del_end': m,
            'insert_text': new_text
        })
    
    return changes

class RequestHandler(BaseHTTPRequestHandler):
    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))

    def send_file(self, file_path, content_type):
        if os.path.exists(file_path):
            with open(file_path, 'r', encoding='utf-8') as f:
                content = f.read()
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.end_headers()
            self.wfile.write(content.encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        parsed_path = urllib.parse.urlparse(self.path)
        
        if parsed_path.path == '/' or parsed_path.path == '':
            self.send_file('index.html', 'text/html')
        elif parsed_path.path == '/index.html':
            self.send_file('index.html', 'text/html')
        elif parsed_path.path == '/styles.css':
            self.send_file('styles.css', 'text/css')
        elif parsed_path.path == '/app.js':
            self.send_file('app.js', 'application/javascript')
        elif parsed_path.path == '/api/documents':
            documents = load_data('documents.json')
            self.send_json(documents)
        elif parsed_path.path == '/api/comments':
            comments = load_data('comments.json')
            self.send_json(comments)
        elif parsed_path.path == '/api/histories':
            histories = load_data('histories.json')
            self.send_json(histories)
        elif parsed_path.path.startswith('/api/histories/'):
            doc_id = parsed_path.path.split('/')[-1]
            histories = load_data('histories.json')
            doc_histories = [h for h in histories if h['docId'] == doc_id]
            doc_histories.sort(key=lambda x: x['createdAt'], reverse=True)
            self.send_json(doc_histories)
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        content_length = int(self.headers['Content-Length'])
        body = self.rfile.read(content_length).decode('utf-8')
        data = json.loads(body)
        
        if self.path == '/api/documents':
            documents = load_data('documents.json')
            new_doc = {
                'id': str(int(datetime.now().timestamp() * 1000)),
                'title': data['title'],
                'content': data['content'],
                'author': data['author'],
                'createdAt': datetime.now().isoformat(),
                'updatedAt': datetime.now().isoformat()
            }
            documents.append(new_doc)
            save_data('documents.json', documents)
            
            histories = load_data('histories.json')
            histories.append({
                'id': str(int(datetime.now().timestamp() * 1000) + 1),
                'docId': new_doc['id'],
                'content': new_doc['content'],
                'createdAt': datetime.now().isoformat()
            })
            save_data('histories.json', histories)
            
            self.send_json(new_doc, 201)
        elif self.path == '/api/comments':
            comments = load_data('comments.json')
            comments.append(data)
            save_data('comments.json', comments)
            self.send_json(data, 201)
        else:
            self.send_response(404)
            self.end_headers()

    def do_PUT(self):
        content_length = int(self.headers['Content-Length'])
        body = self.rfile.read(content_length).decode('utf-8')
        data = json.loads(body)
        
        if self.path.startswith('/api/documents/'):
            doc_id = self.path.split('/')[-1]
            documents = load_data('documents.json')
            
            for i, doc in enumerate(documents):
                if doc['id'] == doc_id:
                    old_content = doc['content']
                    new_content = data['content']
                    
                    if old_content != new_content:
                        comments = load_data('comments.json')
                        doc_comments = [c for c in comments if c['docId'] == doc_id]
                        
                        changes = find_changes(old_content, new_content)
                        for change in changes:
                            for comment in doc_comments:
                                adjust_comment_position(
                                    comment, 
                                    change['del_start'], 
                                    change['del_end'], 
                                    change['insert_text']
                                )
                        
                        save_data('comments.json', comments)
                    
                    documents[i].update({
                        'title': data['title'],
                        'content': new_content,
                        'updatedAt': datetime.now().isoformat()
                    })
                    
                    histories = load_data('histories.json')
                    histories.append({
                        'id': str(int(datetime.now().timestamp() * 1000)),
                        'docId': doc_id,
                        'content': new_content,
                        'createdAt': datetime.now().isoformat()
                    })
                    save_data('histories.json', histories)
                    
                    save_data('documents.json', documents)
                    self.send_json(documents[i])
                    return
            
            self.send_response(404)
            self.end_headers()
        elif self.path.startswith('/api/comments/'):
            comment_id = self.path.split('/')[-1]
            comments = load_data('comments.json')
            
            for i, comment in enumerate(comments):
                if comment['id'] == comment_id:
                    comments[i] = data
                    save_data('comments.json', comments)
                    self.send_json(data)
                    return
            
            self.send_response(404)
            self.end_headers()
        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, format, *args):
        pass

def run_server(port=8080):
    init_data()
    server_address = ('', port)
    httpd = HTTPServer(server_address, RequestHandler)
    print(f'服务器启动在 http://localhost:{port}')
    print('按 Ctrl+C 停止服务器')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\n服务器已停止')
        httpd.server_close()

if __name__ == '__main__':
    run_server()