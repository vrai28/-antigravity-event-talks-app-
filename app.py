from flask import Flask, render_template, jsonify
import requests
import xml.etree.ElementTree as ET
import re
import html
import hashlib

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def strip_html(html_str):
    """Converts HTML to clean plain text, formatting links as 'Text (URL)'."""
    try:
        # Replace <a> tags with 'Text (URL)'
        text_with_links = re.sub(
            r'<a\s+(?:[^>]*?\s+)?href="([^"]*)"[^>]*>(.*?)</a>',
            r'\2 (\1)',
            html_str,
            flags=re.IGNORECASE | re.DOTALL
        )
        # Strip remaining HTML tags
        cleaned = re.sub(r'<[^>]+>', '', text_with_links)
        # Decode HTML entities (e.g., &amp;, &lt;, etc.)
        cleaned = html.unescape(cleaned)
        # Clean up multiple whitespaces
        cleaned = re.sub(r'\s+', ' ', cleaned).strip()
        return cleaned
    except Exception:
        return html_str

def parse_release_notes():
    """Fetches the RSS feed and parses it into individual updates."""
    try:
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
        xml_data = response.content
    except Exception as e:
        raise Exception(f"Failed to fetch feed: {str(e)}")

    try:
        root = ET.fromstring(xml_data)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        entries = root.findall('atom:entry', ns)
        
        parsed_updates = []
        
        for entry in entries:
            # Entry title is usually the date (e.g., "June 17, 2026")
            entry_title = entry.find('atom:title', ns)
            date_str = entry_title.text if entry_title is not None else "Unknown Date"
            
            entry_updated = entry.find('atom:updated', ns)
            raw_date = entry_updated.text if entry_updated is not None else ""
            
            entry_content = entry.find('atom:content', ns)
            if entry_content is None:
                entry_content = entry.find('atom:summary', ns)
                
            content_html = entry_content.text if entry_content is not None else ""
            
            # Use regex to find H3 tags (e.g. <h3>Feature</h3>) and their content
            pattern = re.compile(r'<h3>(.*?)</h3>(.*?)(?=(?:<h3>|$))', re.DOTALL | re.IGNORECASE)
            matches = pattern.findall(content_html)
            
            if not matches:
                # Fallback if structure is different
                # Just treat the entire content as one update of type "Update"
                update_id = hashlib.md5(f"{date_str}-{content_html[:50]}".encode('utf-8')).hexdigest()
                parsed_updates.append({
                    "id": update_id,
                    "date": date_str,
                    "raw_date": raw_date,
                    "type": "Update",
                    "content_html": content_html,
                    "content_text": strip_html(content_html)
                })
            else:
                for idx, (h3_text, body_html) in enumerate(matches):
                    update_type = h3_text.strip()
                    # Clean up body html (remove leading/trailing newlines)
                    body_html = body_html.strip()
                    
                    # Generate a unique stable ID for this update
                    unique_string = f"{date_str}-{update_type}-{idx}-{body_html[:100]}"
                    update_id = hashlib.md5(unique_string.encode('utf-8')).hexdigest()
                    
                    parsed_updates.append({
                        "id": update_id,
                        "date": date_str,
                        "raw_date": raw_date,
                        "type": update_type,
                        "content_html": body_html,
                        "content_text": strip_html(body_html)
                    })
                    
        return parsed_updates
    except Exception as e:
        raise Exception(f"Failed to parse feed: {str(e)}")

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def releases():
    try:
        updates = parse_release_notes()
        return jsonify({
            "success": True,
            "count": len(updates),
            "updates": updates
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
