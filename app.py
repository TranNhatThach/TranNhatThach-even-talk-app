import os
import requests
import xml.etree.ElementTree as ET
from flask import Flask, render_template, jsonify

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/release-notes")
def get_release_notes():
    try:
        # Fetch feed with a timeout
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        xml_data = response.content
        root = ET.fromstring(xml_data)
        
        # Atom feed namespace
        namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', namespaces):
            title_elem = entry.find('atom:title', namespaces)
            id_elem = entry.find('atom:id', namespaces)
            updated_elem = entry.find('atom:updated', namespaces)
            
            # Safe parsing for alternate links
            link = ""
            for l in entry.findall('atom:link', namespaces):
                if l.get('rel') == 'alternate':
                    link = l.get('href')
                    break
            if not link:
                l = entry.find('atom:link', namespaces)
                if l is not None:
                    link = l.get('href')
            
            content_elem = entry.find('atom:content', namespaces)
            
            title = title_elem.text if title_elem is not None else "Unknown Date"
            entry_id = id_elem.text if id_elem is not None else ""
            updated = updated_elem.text if updated_elem is not None else ""
            content = content_elem.text if content_elem is not None else ""
            
            entries.append({
                "id": entry_id,
                "title": title,
                "updated": updated,
                "link": link,
                "content": content
            })
            
        return jsonify({"success": True, "entries": entries})
        
    except requests.exceptions.RequestException as e:
        return jsonify({"success": False, "error": f"Failed to fetch feed: {str(e)}"}), 502
    except ET.ParseError as e:
        return jsonify({"success": False, "error": f"Failed to parse XML: {str(e)}"}), 500
    except Exception as e:
        return jsonify({"success": False, "error": f"An unexpected error occurred: {str(e)}"}), 500

if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
