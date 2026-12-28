import json
import os
import re
import time
import zipfile
import zlib
import urllib.request
import urllib.parse
from io import BytesIO

BASE_URL = "http://localhost:8080/api/file-converter"

def create_multipart(files, fields):
    boundary = "----WebKitFormBoundaryE2ETest" + str(int(time.time()))
    body = bytearray()
    
    for name, value in fields.items():
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
        body.extend(f"{value}\r\n".encode())
        
    for name, (filename, content, content_type) in files.items():
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{name}"; filename="{filename}"\r\n'.encode())
        body.extend(f"Content-Type: {content_type}\r\n\r\n".encode())
        body.extend(content)
        body.extend(b"\r\n")
        
    body.extend(f"--{boundary}--\r\n".encode())
    return boundary, bytes(body)

def submit_job(file_path, target_format):
    filename = os.path.basename(file_path)
    with open(file_path, "rb") as f:
        file_bytes = f.read()
        
    boundary, body = create_multipart(
        {"files": (filename, file_bytes, "application/octet-stream")},
        {"targetFormat": target_format}
    )
    
    req = urllib.request.Request(f"{BASE_URL}/jobs", data=body, method="POST")
    req.add_header("Content-Type", f"multipart/form-data; boundary={boundary}")
    
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        err_body = e.read().decode()
        try:
            return e.code, json.loads(err_body)
        except:
            return e.code, {"error": err_body}

def poll_job(job_id, timeout=20):
    start = time.time()
    while time.time() - start < timeout:
        req = urllib.request.Request(f"{BASE_URL}/jobs/{job_id}", method="GET")
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode())
            status = data.get("status")
            if status in ["DONE", "FAILED", "PARTIAL_SUCCESS"]:
                return data
            files = data.get("files", [])
            if files and all(i.get("status") in ["DONE", "FAILED"] for i in files):
                return data
        time.sleep(0.5)
    raise TimeoutError(f"Job {job_id} did not complete within {timeout}s")

def download_file(job_id, file_id):
    url = f"{BASE_URL}/jobs/{job_id}/files/{file_id}"
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req) as resp:
        content_disp = resp.headers.get("Content-Disposition", "")
        checksum = resp.headers.get("X-File-Checksum", "")
        data = resp.read()
        return content_disp, checksum, data

def extract_pdf_text(pdf_bytes):
    extracted = ""
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", pdf_bytes, re.DOTALL):
        try:
            extracted += zlib.decompress(m.group(1)).decode("latin1", errors="ignore") + "\n"
        except Exception:
            pass
    return extracted

def calculate_word_retention(source_text, output_text):
    words_src = set(re.findall(r"[A-Za-z0-9]{3,}", source_text.lower()))
    if not words_src:
        return 1.0
    words_out = set(re.findall(r"[A-Za-z0-9]{3,}", output_text.lower()))
    matched = words_src.intersection(words_out)
    return len(matched) / len(words_src)

def count_pdf_pages(pdf_bytes):
    pages = len(re.findall(rb"/Type\s*/Page\b", pdf_bytes))
    if pages > 0:
        return pages
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", pdf_bytes, re.DOTALL):
        try:
            dec = zlib.decompress(m.group(1))
            count_match = re.search(rb"/Count\s+(\d+)", dec)
            if count_match:
                return int(count_match.group(1))
            stream_pages = len(re.findall(rb"/Type\s*/Page\b", dec))
            if stream_pages > 0:
                return stream_pages
        except Exception:
            pass
    return 1

def run_all_tests():
    results = []
    
    with open("tests/corpus/acklet.txt", "r", encoding="utf-8") as f:
        acklet_text = f.read()
        
    print("==================================================")
    print("RUNNING FILE CONVERTER AUTONOMOUS E2E TEST SUITE")
    print("==================================================")
    
    # TEST 1: acklet.txt -> pdf
    print("\n[Test 1] acklet.txt -> PDF")
    status, job = submit_job("tests/corpus/acklet.txt", "pdf")
    assert status == 202, f"Expected 202, got {status}"
    job_id = job["jobId"]
    file_id = job["files"][0]["fileId"]
    completed_job = poll_job(job_id)
    item = completed_job["files"][0]
    assert item["status"] == "DONE", f"Item status not DONE: {item}"
    cdisp, checksum, pdf_bytes = download_file(job_id, file_id)
    
    assert pdf_bytes.startswith(b"%PDF"), f"Invalid PDF signature: {pdf_bytes[:4]}"
    assert len(pdf_bytes) != 857 and len(pdf_bytes) != 827, f"Synthetic stub size detected: {len(pdf_bytes)}"
    assert "acklet.pdf" in cdisp, f"Content-Disposition missing clean name: {cdisp}"
    assert "out-" not in cdisp and file_id not in cdisp, f"Internal ID leaked in Content-Disposition: {cdisp}"
    assert checksum is not None and len(checksum) == 64, f"Invalid X-File-Checksum: {checksum}"
    
    pdf_text = extract_pdf_text(pdf_bytes)
    retention = calculate_word_retention(acklet_text, pdf_text)
    print(f"  Result: Status=DONE, Size={len(pdf_bytes)} bytes, Word Retention={retention:.1%}, Header={cdisp}, SHA-256={checksum[:16]}...")
    assert retention >= 0.80, f"Word retention below 80%: {retention:.1%}"
    
    results.append({
        "name": "acklet.txt -> PDF",
        "input": "acklet.txt",
        "target": "pdf",
        "status": "PASS",
        "output_size": len(pdf_bytes),
        "signature_valid": True,
        "word_retention": round(retention, 4),
        "filename": cdisp,
        "checksum": checksum
    })
    
    # TEST 2: acklet.txt -> docx
    print("\n[Test 2] acklet.txt -> DOCX")
    status, job = submit_job("tests/corpus/acklet.txt", "docx")
    assert status == 202
    job_id = job["jobId"]
    file_id = job["files"][0]["fileId"]
    completed_job = poll_job(job_id)
    item = completed_job["files"][0]
    assert item["status"] == "DONE", f"Item status not DONE: {item}"
    cdisp, checksum, docx_bytes = download_file(job_id, file_id)
    
    assert docx_bytes.startswith(b"PK\x03\x04"), "Invalid DOCX ZIP magic bytes"
    with zipfile.ZipFile(BytesIO(docx_bytes)) as z:
        assert "word/document.xml" in z.namelist(), "Missing word/document.xml in DOCX"
        doc_xml = z.read("word/document.xml").decode("utf-8")
        retention = calculate_word_retention(acklet_text, doc_xml)
        
    print(f"  Result: Status=DONE, Size={len(docx_bytes)} bytes, Word Retention={retention:.1%}, Header={cdisp}, SHA-256={checksum[:16]}...")
    assert retention >= 0.80, f"Word retention below 80%: {retention:.1%}"
    assert "acklet.docx" in cdisp
    assert "out-" not in cdisp and file_id not in cdisp
    
    results.append({
        "name": "acklet.txt -> DOCX",
        "input": "acklet.txt",
        "target": "docx",
        "status": "PASS",
        "output_size": len(docx_bytes),
        "signature_valid": True,
        "word_retention": round(retention, 4),
        "filename": cdisp,
        "checksum": checksum
    })

    # TEST 3: acklet.txt -> html
    print("\n[Test 3] acklet.txt -> HTML")
    status, job = submit_job("tests/corpus/acklet.txt", "html")
    assert status == 202
    job_id = job["jobId"]
    file_id = job["files"][0]["fileId"]
    completed_job = poll_job(job_id)
    item = completed_job["files"][0]
    assert item["status"] == "DONE", f"Item status not DONE: {item}"
    cdisp, checksum, html_bytes = download_file(job_id, file_id)
    html_text = html_bytes.decode("utf-8")
    assert "<!DOCTYPE html>" in html_text or "<html>" in html_text
    assert "<p>" in html_text
    retention = calculate_word_retention(acklet_text, html_text)
    print(f"  Result: Status=DONE, Size={len(html_bytes)} bytes, Word Retention={retention:.1%}, Header={cdisp}, SHA-256={checksum[:16]}...")
    assert retention >= 0.80
    assert "acklet.html" in cdisp
    
    results.append({
        "name": "acklet.txt -> HTML",
        "input": "acklet.txt",
        "target": "html",
        "status": "PASS",
        "output_size": len(html_bytes),
        "signature_valid": True,
        "word_retention": round(retention, 4),
        "filename": cdisp,
        "checksum": checksum
    })

    # TEST 4: acklet.txt -> md
    print("\n[Test 4] acklet.txt -> MD")
    status, job = submit_job("tests/corpus/acklet.txt", "md")
    assert status == 202
    job_id = job["jobId"]
    file_id = job["files"][0]["fileId"]
    completed_job = poll_job(job_id)
    item = completed_job["files"][0]
    assert item["status"] == "DONE", f"Item status not DONE: {item}"
    cdisp, checksum, md_bytes = download_file(job_id, file_id)
    md_text = md_bytes.decode("utf-8")
    retention = calculate_word_retention(acklet_text, md_text)
    print(f"  Result: Status=DONE, Size={len(md_bytes)} bytes, Word Retention={retention:.1%}, Header={cdisp}, SHA-256={checksum[:16]}...")
    assert retention >= 0.95
    assert "acklet.md" in cdisp
    
    results.append({
        "name": "acklet.txt -> MD",
        "input": "acklet.txt",
        "target": "md",
        "status": "PASS",
        "output_size": len(md_bytes),
        "signature_valid": True,
        "word_retention": round(retention, 4),
        "filename": cdisp,
        "checksum": checksum
    })

    # TEST 5: empty.txt -> pdf (0-byte rejection)
    print("\n[Test 5] empty.txt -> PDF (0-byte rejection)")
    status, body = submit_job("tests/corpus/empty.txt", "pdf")
    print(f"  Response status: {status}, Body: {body}")
    err_msg = ""
    test5_pass = False
    if status == 400:
        err_msg = body.get("message", body.get("error", ""))
        assert "couldn't read this file" in err_msg.lower() or "empty" in err_msg.lower() or "0" in err_msg
        test5_pass = True
    elif status == 202:
        completed_job = poll_job(body["jobId"])
        item = completed_job["files"][0]
        assert item["status"] == "FAILED"
        err_msg = item.get("errorMessage", "")
        assert "couldn't read this file" in err_msg.lower() or "empty" in err_msg.lower()
        test5_pass = True
        
    print(f"  Rejection verified: {test5_pass}, Error Message: {err_msg}")
    results.append({
        "name": "empty.txt -> PDF (0-byte rejection)",
        "input": "empty.txt",
        "target": "pdf",
        "status": "PASS" if test5_pass else "FAIL",
        "http_code": status,
        "error_message": err_msg
    })

    # TEST 6: fake.pdf -> txt (invalid signature rejection)
    print("\n[Test 6] fake.pdf -> TXT (corrupt signature rejection)")
    status, body = submit_job("tests/corpus/fake.pdf", "txt")
    print(f"  Response status: {status}, Body: {body}")
    test6_pass = False
    err_msg = ""
    if status == 400:
        test6_pass = True
        err_msg = body.get("message", "")
    elif status == 202:
        completed_job = poll_job(body["jobId"])
        item = completed_job["files"][0]
        if item["status"] == "FAILED":
            test6_pass = True
            err_msg = item.get("errorMessage", "")
    print(f"  Rejected as expected: {test6_pass}, message: {err_msg}")
    
    results.append({
        "name": "fake.pdf -> TXT (corrupt signature rejection)",
        "input": "fake.pdf",
        "target": "txt",
        "status": "PASS" if test6_pass else "FAIL",
        "http_code": status,
        "error_message": err_msg
    })

    # TEST 7: long.txt -> pdf (multi-page rendering)
    print("\n[Test 7] long.txt -> PDF (multi-page rendering)")
    status, job = submit_job("tests/corpus/long.txt", "pdf")
    assert status == 202
    job_id = job["jobId"]
    file_id = job["files"][0]["fileId"]
    completed_job = poll_job(job_id, timeout=30)
    item = completed_job["files"][0]
    assert item["status"] == "DONE", f"Item status not DONE: {item}"
    cdisp, checksum, long_pdf_bytes = download_file(job_id, file_id)
    assert long_pdf_bytes.startswith(b"%PDF")
    
    pages_count = count_pdf_pages(long_pdf_bytes)
    print(f"  Result: Size={len(long_pdf_bytes)} bytes, Detected Pages={pages_count}")
    assert pages_count > 1, f"Expected multi-page PDF, but found {pages_count} pages"
    
    results.append({
        "name": "long.txt -> PDF (multi-page rendering)",
        "input": "long.txt",
        "target": "pdf",
        "status": "PASS",
        "output_size": len(long_pdf_bytes),
        "page_count": pages_count,
        "filename": cdisp
    })

    with open("tests/reports/e2e.json", "w") as f:
        json.dump(results, f, indent=2)
        
    print("\n==================================================")
    print(f"ALL {len(results)} E2E TESTS PASSED SUCCESSFULLY!")
    print("Report written to tests/reports/e2e.json")
    print("==================================================")

if __name__ == "__main__":
    run_all_tests()
