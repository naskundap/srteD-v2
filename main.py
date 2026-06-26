import os
import shutil
import base64
from io import BytesIO
import threading
import time
import tkinter as tk
from tkinter import filedialog
from PIL import Image
from exif import Image as ExifImage
import eel
import pygame

eel.init('web')

SOURCE_DIR = ""
PHOTO_LIST = []
CURRENT_INDEX = 0
HISTORY_STACK = []

FOLDER_MAP = {
    "1": "1_Best",
    "2": "2_Good",
    "3": "3_Medium",
    "4": "4_Bad",
    "5": "5_Trash"
}

def get_image_payload(index):
    global SOURCE_DIR, PHOTO_LIST
    if not PHOTO_LIST or index < 0 or index >= len(PHOTO_LIST):
        return None
    
    filename = PHOTO_LIST[index]
    file_path = os.path.join(SOURCE_DIR, filename)
    
    metadata = {
        "filename": filename,
        "date": "--",
        "res": "--",
        "camera": "--",
        "specs": "--"
    }
    
    try:
        with Image.open(file_path) as img:
            w, h = img.size
            metadata["res"] = f"{w} x {h} px"
            
            img_copy = img.copy()
            img_copy.thumbnail((1450, 1450), Image.Resampling.LANCZOS)
            buffered = BytesIO()
            img_copy.save(buffered, format="JPEG", quality=90)
            img_base64 = base64.b64encode(buffered.getvalue()).decode('utf-8')
            
        with open(file_path, 'rb') as img_file:
            my_image = ExifImage(img_file.read())
            if my_image.has_exif:
                metadata["camera"] = my_image.get("model", "Unknown Hardware")
                metadata["date"] = my_image.get("datetime_original", "--")
                
                shutter = my_image.get("exposure_time", "")
                aperture = my_image.get("f_number", "")
                iso = my_image.get("iso_speed_ratings", "")
                
                shutter_str = f"1/{int(1/shutter)}s" if shutter and shutter < 1.0 else f"{shutter}s" if shutter else "--"
                aperture_str = f"f/{aperture}" if aperture else "--"
                iso_str = f"ISO {iso}" if iso else "--"
                metadata["specs"] = f"{shutter_str}  ·  {aperture_str}  ·  {iso_str}"
    except Exception as e:
        img_base64 = ""
        metadata["filename"] = f"Error Loading Data: {str(e)}"

    return {
        "img_data": f"data:image/jpeg;base64,{img_base64}",
        "metadata": metadata,
        "counter": f"{index + 1} / {len(PHOTO_LIST)}"
    }

# Fungsi pembungkus status global agar sinkronisasi list kanan 100% akurat
def get_current_state():
    global PHOTO_LIST, CURRENT_INDEX
    return {
        "payload": get_image_payload(CURRENT_INDEX),
        "photo_list": PHOTO_LIST,
        "current_index": CURRENT_INDEX
    }

@eel.expose
def python_open_folder():
    global SOURCE_DIR, PHOTO_LIST, CURRENT_INDEX, HISTORY_STACK
    root = tk.Tk()
    root.withdraw()
    root.attributes('-topmost', True)
    
    selected = filedialog.askdirectory()
    root.destroy()
    
    if not selected:
        return {"status": "cancelled"}
        
    SOURCE_DIR = selected
    extensions = ('.jpg', '.jpeg', '.png', '.arw', '.cr2', '.nef')
    PHOTO_LIST = [f for f in os.listdir(SOURCE_DIR) if f.lower().endswith(extensions)]
    CURRENT_INDEX = 0
    HISTORY_STACK.clear()
    
    if not PHOTO_LIST:
        return {"status": "empty", "path": SOURCE_DIR}
        
    return {"status": "success", "path": SOURCE_DIR, "state": get_current_state()}

@eel.expose
def python_get_payload_at(index):
    global CURRENT_INDEX, PHOTO_LIST
    if 0 <= index < len(PHOTO_LIST):
        CURRENT_INDEX = index
        return get_current_state()
    return None

@eel.expose
def python_action_move(rating_key):
    global SOURCE_DIR, PHOTO_LIST, CURRENT_INDEX, HISTORY_STACK
    if CURRENT_INDEX >= len(PHOTO_LIST):
        return None
        
    filename = PHOTO_LIST[CURRENT_INDEX]
    src = os.path.join(SOURCE_DIR, filename)
    target_folder = FOLDER_MAP[rating_key]
    dest_dir = os.path.join(SOURCE_DIR, target_folder)
    
    if not os.path.exists(dest_dir):
        os.makedirs(dest_dir)
        
    dest_path = os.path.join(dest_dir, filename)
    
    try:
        shutil.move(src, dest_path)
        HISTORY_STACK.append((filename, src, dest_path))
        PHOTO_LIST.pop(CURRENT_INDEX)
    except:
        pass
        
    return get_current_state()

@eel.expose
def python_action_undo():
    global PHOTO_LIST, CURRENT_INDEX, HISTORY_STACK
    if not HISTORY_STACK:
        if CURRENT_INDEX > 0:
            CURRENT_INDEX -= 1
            return get_current_state()
        return None
        
    filename, original_src, current_dest = HISTORY_STACK.pop()
    try:
        shutil.move(current_dest, original_src)
        PHOTO_LIST.insert(CURRENT_INDEX, filename)
    except:
        pass
        
    return get_current_state()

@eel.expose
def python_action_skip():
    global PHOTO_LIST, CURRENT_INDEX
    if CURRENT_INDEX < len(PHOTO_LIST) - 1:
        CURRENT_INDEX += 1
        return get_current_state()
    return "END"

def joystick_loop():
    pygame.init()
    pygame.joystick.init()
    joystick = None
    trigger_locked = False
    
    while True:
        pygame.event.pump()
        if pygame.joystick.get_count() > 0:
            if not joystick:
                joystick = pygame.joystick.Joystick(0)
                joystick.init()
                eel.js_update_controller(True, joystick.get_name()[:14].lower())()
            
            for event in pygame.event.get():
                if event.type == pygame.JOYBUTTONDOWN:
                    btn = event.button
                    if btn == 0: eel.js_trigger_action("1")()
                    elif btn == 1: eel.js_trigger_action("2")()
                    elif btn == 2: eel.js_trigger_action("3")()
                    elif btn == 3: eel.js_trigger_action("4")()
                    elif btn == 4: eel.js_trigger_action("undo")()
                    elif btn == 5: eel.js_trigger_action("next")()
            
            try:
                num_axes = joystick.get_numaxes()
                if num_axes > 4:
                    rt_val = joystick.get_axis(4) if num_axes == 5 else joystick.get_axis(5)
                    if rt_val > 0.5 and not trigger_locked:
                        eel.js_trigger_action("5")()
                        trigger_locked = True
                    elif rt_val < 0.1:
                        trigger_locked = False
            except:
                pass
        else:
            if joystick:
                joystick = None
                eel.js_update_controller(False, "")()
        time.sleep(0.05)

threading.Thread(target=joystick_loop, daemon=True).start()

try:
    eel.start('index.html', size=(1400, 880))
except (SystemExit, MemoryError):
    pass