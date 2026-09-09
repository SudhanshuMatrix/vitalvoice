import sys
import fitz
from PIL import Image
import io
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("test_ocr")

# Import functions from main.py
sys.path.append(".")
from app.main import extract_text_and_ocr

def test_pipeline():
    logger.info("Creating dummy PDF in-memory...")
    # 1. Create a digital text PDF
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 50), "VitalVoice Clinical Report\nPatient: John Doe\nDiagnosis: Mild Hypertension\nPrescription: Lisinopril 10mg once daily.", fontsize=12)
    pdf_bytes = doc.write()
    doc.close()
    
    logger.info("Running extract_text_and_ocr on digital PDF...")
    result_text = extract_text_and_ocr(pdf_bytes)
    print("--- Digital PDF Extraction Result ---")
    print(result_text)
    print("-------------------------------------")
    
    # Verify that the text was extracted correctly
    assert "John Doe" in result_text
    assert "Mild Hypertension" in result_text
    logger.info("Digital PDF text extraction test passed!")

    # 2. Test empty page (will trigger easyocr on CPU)
    logger.info("Creating empty PDF page to trigger local OCR...")
    doc2 = fitz.open()
    page2 = doc2.new_page()  # Completely blank page
    pdf_bytes_empty = doc2.write()
    doc2.close()
    
    logger.info("Running extract_text_and_ocr on empty PDF (this will trigger EasyOCR on CPU)...")
    result_text_empty = extract_text_and_ocr(pdf_bytes_empty)
    print("--- OCR Result for Empty PDF Page ---")
    print(result_text_empty)
    print("--------------------------------------")
    logger.info("OCR test finished successfully!")

if __name__ == "__main__":
    test_pipeline()
